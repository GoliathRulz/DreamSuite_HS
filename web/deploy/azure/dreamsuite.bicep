// dreamsuite.bicep - the second Azure template for a DreamSuite Admin of your own: one container app (exactly one
// replica, HTTPS only) in a Container Apps environment on its own virtual network, Azure Database for PostgreSQL
// flexible server 18 reachable only inside that network (private DNS, TLS checked), and the data folder on an Azure
// Files share mounted over SMB. The app pulls its image with its own identity, so the registry has no password.
// Flow: after base.bicep and a first run of .github/workflows/deploy-azure.yml (which pushes the image), deploy this
// with that image, the deploy identity's principal id and a database password; it prints the address to open. Later
// releases only change the app's image (the workflow).
// Works with: web/deploy/azure/base.bicep, .github/workflows/deploy-azure.yml, web/Dockerfile, docs/CLOUD.md.

@description('The image in your registry, by digest: <registry>.azurecr.io/dreamsuite@sha256:...')
param image string

@description('The registry base.bicep made (its azureRegistry output).')
param registryName string

@description('The deploy identity\'s principal id (base.bicep output deployerPrincipalId).')
param deployerPrincipalId string

@secure()
@minLength(16)
@description('A long random password for the database (16 characters or more). Kept only as an app secret.')
param dbPassword string

@description('Your own domain for the Admin, such as https://admin.example.com, or empty for the address Azure gives.')
param customOrigin string = ''

@description('Where to put everything; defaults to the resource group\'s own region.')
param location string = resourceGroup().location

var name = 'dreamsuite'
var suffix = uniqueString(resourceGroup().id)
// The built-in roles this template hands out (Azure built-in roles reference): AcrPull for the app, Contributor on the
// app and its environment only for the deploy identity.
var acrPullRole = '7f951dda-4ed3-4680-a7ca-43fe172d538d'
var contributorRole = 'b24988ac-6180-42a0-ab88-20f7382dd24c'

resource registry 'Microsoft.ContainerRegistry/registries@2025-04-01' existing = {
  name: registryName
}

// The app's own identity: it pulls images and nothing else.
resource appId 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' = {
  name: '${name}-app'
  location: location
}

resource pull 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(registry.id, appId.id, acrPullRole)
  scope: registry
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', acrPullRole)
    principalId: appId.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

// The network: one subnet for the apps, one for the database (each delegated to its service).
resource net 'Microsoft.Network/virtualNetworks@2024-07-01' = {
  name: '${name}-net'
  location: location
  properties: {
    addressSpace: { addressPrefixes: ['10.40.0.0/16'] }
    subnets: [
      {
        name: 'apps'
        properties: {
          addressPrefix: '10.40.0.0/23'
          delegations: [{ name: 'apps', properties: { serviceName: 'Microsoft.App/environments' } }]
        }
      }
      {
        name: 'db'
        properties: {
          addressPrefix: '10.40.2.0/24'
          delegations: [{ name: 'db', properties: { serviceName: 'Microsoft.DBforPostgreSQL/flexibleServers' } }]
        }
      }
    ]
  }
}

resource dbDns 'Microsoft.Network/privateDnsZones@2024-06-01' = {
  name: '${name}${suffix}.private.postgres.database.azure.com'
  location: 'global'
}

resource dbDnsLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2024-06-01' = {
  parent: dbDns
  name: 'net'
  location: 'global'
  properties: {
    virtualNetwork: { id: net.id }
    registrationEnabled: false
  }
}

// The database: PostgreSQL 18, private to the network, 7 days of backups.
resource db 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: '${name}-db-${suffix}'
  location: location
  sku: { name: 'Standard_B1ms', tier: 'Burstable' }
  properties: {
    version: '18'
    administratorLogin: 'dreamsuite'
    administratorLoginPassword: dbPassword
    storage: { storageSizeGB: 32 }
    backup: { backupRetentionDays: 7, geoRedundantBackup: 'Disabled' }
    network: {
      delegatedSubnetResourceId: net.properties.subnets[1].id
      privateDnsZoneArmResourceId: dbDns.id
      publicNetworkAccess: 'Disabled'
    }
  }
  dependsOn: [dbDnsLink]
}

resource dbName 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: db
  name: 'dreamsuite'
}

// The data folder: a file share in a storage account that takes HTTPS and TLS 1.2 or later only.
resource files 'Microsoft.Storage/storageAccounts@2025-01-01' = {
  name: 'dsdata${suffix}'
  location: location
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowBlobPublicAccess: false
  }
}

resource share 'Microsoft.Storage/storageAccounts/fileServices/shares@2025-01-01' = {
  name: '${files.name}/default/data'
  properties: { shareQuota: 5 }
}

resource env 'Microsoft.App/managedEnvironments@2025-01-01' = {
  name: '${name}-env'
  location: location
  properties: {
    vnetConfiguration: { infrastructureSubnetId: net.properties.subnets[0].id }
    workloadProfiles: [{ name: 'Consumption', workloadProfileType: 'Consumption' }]
  }
}

resource envFiles 'Microsoft.App/managedEnvironments/storages@2025-01-01' = {
  parent: env
  name: 'data'
  properties: {
    azureFile: {
      accountName: files.name
      accountKey: files.listKeys().keys[0].value
      shareName: 'data'
      accessMode: 'ReadWrite'
    }
  }
  dependsOn: [share]
}

var origin = empty(customOrigin) ? 'https://${name}.${env.properties.defaultDomain}' : customOrigin

resource app 'Microsoft.App/containerApps@2025-01-01' = {
  name: name
  location: location
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${appId.id}': {} } }
  properties: {
    environmentId: env.id
    workloadProfileName: 'Consumption'
    configuration: {
      ingress: { external: true, targetPort: 8080, transport: 'http', allowInsecure: false }
      registries: [{ server: registry.properties.loginServer, identity: appId.id }]
      secrets: [
        {
          name: 'database-url'
          value: 'postgresql://dreamsuite:${uriComponent(dbPassword)}@${db.properties.fullyQualifiedDomainName}:5432/dreamsuite'
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'main'
          image: image
          resources: { cpu: json('0.5'), memory: '1Gi' }
          env: [
            { name: 'DREAMSUITE_ORIGIN', value: origin }
            { name: 'DREAMSUITE_TRUST_PROXY', value: '1' }
            { name: 'PORT', value: '8080' }
            { name: 'DATABASE_SSL', value: 'require' }
            { name: 'DATABASE_URL', secretRef: 'database-url' }
          ]
          volumeMounts: [{ volumeName: 'data', mountPath: '/var/lib/dreamsuite' }]
          probes: [
            { type: 'Liveness', httpGet: { path: '/healthz', port: 8080 }, periodSeconds: 30 }
            { type: 'Readiness', httpGet: { path: '/healthz', port: 8080 }, periodSeconds: 10 }
          ]
        }
      ]
      scale: { minReplicas: 1, maxReplicas: 1 }
      // The share is mounted for the app's own user only (the image runs as uid 10001); SMB has no owner of its own.
      volumes: [
        {
          name: 'data'
          storageType: 'AzureFile'
          storageName: envFiles.name
          mountOptions: 'uid=10001,gid=10001,dir_mode=0700,file_mode=0600'
        }
      ]
    }
  }
  dependsOn: [pull, dbName]
}

// The deploy identity may change this app and its environment, and nothing else in the subscription.
resource deployApp 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(app.id, deployerPrincipalId, contributorRole)
  scope: app
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', contributorRole)
    principalId: deployerPrincipalId
    principalType: 'ServicePrincipal'
  }
}

resource deployEnv 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(env.id, deployerPrincipalId, contributorRole)
  scope: env
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', contributorRole)
    principalId: deployerPrincipalId
    principalType: 'ServicePrincipal'
  }
}

@description('Open this address; it is also the Admin\'s DREAMSUITE_ORIGIN.')
output address string = origin
