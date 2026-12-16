// base.bicep - the first of two Azure templates for a DreamSuite Admin of your own: an Azure Container Registry for
// the Admin's images and a deploy identity that ONE GitHub repository's "azure" environment may use through GitHub's
// OpenID Connect token, so no Azure key or password is stored anywhere. Here the identity may only push images to
// this registry.
// Flow: deploy this into an empty resource group, put its outputs in the repository's "azure" environment, run
// .github/workflows/deploy-azure.yml once with "first run" ticked (it pushes the image), then deploy dreamsuite.bicep.
// Works with: web/deploy/azure/dreamsuite.bicep, .github/workflows/deploy-azure.yml, docs/CLOUD.md.

@description('owner/name of the repository that deploys (your copy of DreamSuite_HS).')
param gitHubRepository string

@description('Where to put everything; defaults to the resource group\'s own region.')
param location string = resourceGroup().location

// The built-in AcrPush role's id (Azure built-in roles reference). dreamsuite.bicep later lets the identity change the
// Admin's app and its environment, and nothing else.
var acrPushRole = '8311e382-0749-4cb8-b61a-304f252e45ec'

resource registry 'Microsoft.ContainerRegistry/registries@2025-04-01' = {
  name: 'dreamsuite${uniqueString(resourceGroup().id)}'
  location: location
  sku: { name: 'Basic' }
  properties: {
    adminUserEnabled: false
  }
}

resource deployer 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' = {
  name: 'dreamsuite-deploy'
  location: location
}

// Trusts GitHub's token only for the repository's "azure" environment.
resource trust 'Microsoft.ManagedIdentity/userAssignedIdentities/federatedIdentityCredentials@2024-11-30' = {
  parent: deployer
  name: 'github-azure-environment'
  properties: {
    issuer: 'https://token.actions.githubusercontent.com'
    subject: 'repo:${gitHubRepository}:environment:azure'
    audiences: ['api://AzureADTokenExchange']
  }
}

resource push 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(registry.id, deployer.id, acrPushRole)
  scope: registry
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', acrPushRole)
    principalId: deployer.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

@description('Put in the repository\'s "azure" environment as AZURE_CLIENT_ID.')
output azureClientId string = deployer.properties.clientId
@description('Put in the repository\'s "azure" environment as AZURE_TENANT_ID.')
output azureTenantId string = deployer.properties.tenantId
@description('Put in the repository\'s "azure" environment as AZURE_REGISTRY.')
output azureRegistry string = registry.name
@description('Give to dreamsuite.bicep as deployerPrincipalId.')
output deployerPrincipalId string = deployer.properties.principalId
