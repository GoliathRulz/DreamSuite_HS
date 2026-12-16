# Run your DreamSuite Admin on Azure or AWS

**In short:** besides Render, Docker Compose and by hand ([SELF-HOSTING.md](SELF-HOSTING.md)), the Admin can run in
your own Microsoft Azure or Amazon Web Services account. Each cloud gets two templates and one GitHub workflow in this
repository. GitHub signs in to your cloud with its own short-lived OpenID Connect token, so no cloud key or password
is stored in GitHub, in DreamSuite or on your PC. Your PC can start a deploy as a job, approved with its 2FA Auth Code.

**Status, said plainly:** the templates and workflows are checked by their own tools (Bicep's linter, `cfn-lint`,
`actionlint`) and follow each cloud's documentation, linked below. They have **not yet been deployed on a real Azure
or AWS account**. Until a release note says so, treat the first deploy as a test, on an account with nothing else in
it, and tell us what happened.

## What each cloud runs

| Part | Azure | AWS |
|---|---|---|
| The Admin | Azure Container Apps, one replica, HTTPS by Azure | Amazon ECS Express Mode on Fargate, one task, HTTPS by its load balancer |
| Database | Azure Database for PostgreSQL flexible server 18, private to its own network, TLS checked | Amazon RDS for PostgreSQL 18, not public, encrypted, TLS checked against Amazon's certificate bundle |
| Database password | A parameter you choose, kept only as an app secret | Made and kept by RDS in AWS Secrets Manager, read by the task at start |
| Data folder (sign-in vaults, chat and client keys) | Azure Files share over SMB, mounted for the app's user only (`uid=10001`, folders 0700, files 0600; Microsoft documents `mountOptions` but not these values for Container Apps, so INFERRED until a real deploy) | Amazon EFS, encrypted, TLS only, through one access point owned by the app's user |
| Images | Your Azure Container Registry | Your Amazon ECR repository (tags cannot be overwritten, scanned on push) |
| GitHub sign-in | A managed identity that trusts only your repository's `azure` environment | An IAM role that trusts only your repository's `aws` environment |

Exactly one copy of the Admin runs. It keeps its wrong-try waits and quiet-session clocks in memory, so it is never
scaled out.

## Before you start

1. Make your own copy of DreamSuite_HS on GitHub (a fork, or a private copy) and keep its release tags.
2. In that repository, **Settings, Environments**: make an environment named `azure` or `aws`. Add yourself as a
   **required reviewer**, so a deploy waits for your yes on GitHub as well
   ([GitHub: environments](https://docs.github.com/actions/deployment/targeting-different-environments/using-environments-for-deployment)).
3. For deploys from your PC: the `GITHUB_TOKEN` in your PC vault needs **Actions: Read and write** on that repository
   (a fine-grained token).

## Azure

1. Make an empty resource group. Deploy [`web/deploy/azure/base.bicep`](../web/deploy/azure/base.bicep) into it with
   `gitHubRepository` set to `owner/name`. It makes the registry and the deploy identity.
2. Put its outputs in the `azure` environment's **variables**: `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`,
   `AZURE_REGISTRY`, and also `AZURE_SUBSCRIPTION_ID` and `AZURE_RESOURCE_GROUP`.
3. Run the **deploy-azure** workflow with the release tag and **First run** ticked. It builds and pushes the image and
   prints its address by digest.
4. Deploy [`web/deploy/azure/dreamsuite.bicep`](../web/deploy/azure/dreamsuite.bicep) with that image, the registry
   name, the deploy identity's `deployerPrincipalId` and a long random database password. Its `address` output is the
   address to open. To use your own domain later, add it to the container app and deploy again with `customOrigin`.
5. Open the address and make the owner with the setup code from the app's log stream (Container Apps, **Log
   stream**). Never share it.

Docs used: [Container Apps storage mounts](https://learn.microsoft.com/azure/container-apps/storage-mounts),
[PostgreSQL flexible server versions](https://learn.microsoft.com/azure/postgresql/flexible-server/concepts-supported-versions),
[built-in roles](https://learn.microsoft.com/azure/role-based-access-control/built-in-roles).

## AWS

1. Deploy [`web/deploy/aws/github-role.yaml`](../web/deploy/aws/github-role.yaml) as a CloudFormation stack, with
   `GitHubRepository` set to `owner/name` and `AppStackName` set to the name you will give the app stack (for example
   `dreamsuite`). Choose `MakeGitHubProvider` no if your account already trusts GitHub.
2. Put its outputs in the `aws` environment's **variables**: `AWS_DEPLOY_ROLE`, `AWS_STACK_ROLE`,
   `AWS_ECR_REPOSITORY`, and also `AWS_REGION` and `AWS_STACK` (the app stack's name).
3. Run the **deploy-aws** workflow with the release tag once. It builds the image, adds the Amazon RDS certificate
   bundle for your Region, and pushes it; the stack update fails the first time because the app stack does not exist
   yet. Copy the image reference it printed (`...@sha256:...`).
4. Make the app stack from [`web/deploy/aws/dreamsuite.yaml`](../web/deploy/aws/dreamsuite.yaml) with that image,
   `Origin` set to `https://pending.invalid`, your VPC, its IPv4 range and two subnets. When it is done, update the
   stack with `Origin` set to `https://` and its **Endpoint** output.
5. Open the address and make the owner with the setup code from the task's log in CloudWatch. Never share it.

Docs used: [ECS Express Mode](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/express-service-overview.html),
[CreateExpressGatewayService](https://docs.aws.amazon.com/AmazonECS/latest/APIReference/API_CreateExpressGatewayService.html),
[EFS volumes](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/efs-volumes.html),
[RDS TLS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html),
[CloudFormation deploy](https://docs.aws.amazon.com/cli/latest/reference/cloudformation/deploy/index.html).

## Updating

Read the release notes, back up (Azure: the database's own backups and a copy of the file share; AWS: RDS snapshots
and AWS Backup for EFS), then either run the workflow with the new tag on GitHub, or ask your PC for **Deploy to
Azure** or **Deploy to AWS** on the web Admin's Your devices page and approve it with that PC's 2FA Auth Code. The PC
reads your repository's latest release and starts the workflow for it; it never holds a cloud key. Then update each PC
with its Update button.

## What it costs

You pay your cloud for what these templates make: a small database, one small container, storage, and on AWS a load
balancer. Check your cloud's own price calculator before you start; DreamSuite adds no charge.
