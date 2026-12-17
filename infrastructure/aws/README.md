# Salon POS — AWS Infrastructure

Terraform-managed AWS infrastructure for the Salon POS public demonstration environment.

The application is deployed on a single EC2 instance running Ubuntu 24.04 LTS. Docker Compose runs the Salon POS application, self-hosted Supabase services and Caddy reverse proxy.

**Deployment status: Deployed and operational.**

**Region:** `us-east-1`

**Application:** https://54-224-119-67.sslip.io

This document describes the deployed environment and the infrastructure configuration maintained in this directory.

## 1. Infrastructure overview

The current deployment consists of:

| Component | Deployed configuration |
|---|---|
| Region | `us-east-1` |
| VPC | `10.60.0.0/16` |
| Subnet | One public subnet |
| Internet connectivity | Internet Gateway and public route |
| Compute | One EC2 `m7i-flex.large` instance |
| Operating system | Ubuntu 24.04 LTS, x86_64 |
| Public address | Elastic IP |
| Application access | HTTPS through Caddy |
| Administration | AWS Systems Manager Session Manager |
| Root storage | Encrypted gp3 EBS volume |
| Persistent data | Separate encrypted 20 GiB gp3 EBS volume |
| Container runtime | Docker Engine and Docker Compose |
| Infrastructure as Code | Terraform |

The instance uses IMDSv2 with metadata hop limit 1. SSH access is disabled.

This is a single-instance, single-AZ demonstration environment. It does not provide automatic failover or high availability.

## 2. Network and access design

The VPC uses CIDR `10.60.0.0/16`.

A public subnet provides internet connectivity through an Internet Gateway and a default route.

The EC2 security group allows:

- Inbound TCP 80 for HTTP redirection.
- Inbound TCP 443 for HTTPS.
- Outbound TCP 80 and 443.

SSH and PostgreSQL are not exposed through public security group rules.

The instance has an Elastic IP associated with it. The public application hostname uses `sslip.io`, avoiding the need for a Route 53 hosted zone.

### Administrative access

AWS Systems Manager Session Manager is used for administrative access.

The EC2 instance profile includes `AmazonSSMManagedInstanceCore`. No public SSH access or EC2 key pair is required.

Administrative commands are executed through an SSM session on the EC2 instance.

## 3. Persistent storage

The EC2 instance uses separate root and data EBS volumes.

The dedicated 20 GiB gp3 data volume is encrypted and mounted at:

```text
/data
```

The deployment uses this volume for persistent application infrastructure data, including:

- PostgreSQL data.
- Supabase configuration.
- Runtime deployment files.
- Server-side secrets.
- Caddy persistent data and configuration.
- Deployment artifacts.

The data volume is separate from the operating system root volume.

**Important:** The data volume is not a backup. The current deployment does not include an automated database backup and restore workflow.

Before changing or destroying infrastructure, review the Terraform plan and verify the persistence and backup requirements.

## 4. Host bootstrap

The EC2 user-data template is:

```text
templates/user-data.sh.tftpl
```

It prepares the operating system and performs the following tasks:

1. Validates the expected x86_64 architecture.
2. Waits for outbound connectivity and the data volume.
3. Identifies the volume and formats it only when no filesystem exists.
4. Mounts the volume at `/data`.
5. Installs Docker Engine and the Compose plugin.
6. Configures Docker log rotation.
7. Enables unattended security updates without automatic reboot.
8. Disables and masks SSH services.
9. Creates the required deployment and secrets directories.

The bootstrap script prepares the host. Supabase, Caddy and Salon POS are deployed afterwards through Systems Manager.

## 5. Container deployment

The application and backend stack is deployed separately from the Terraform infrastructure.

The active deployment includes six containers:

| Container | Responsibility |
|---|---|
| `salon-pos` | React application and Node.js server |
| `auth` | Supabase authentication |
| `db` | PostgreSQL |
| `rest` | PostgREST data API |
| `api-gw` | Supabase API gateway |
| `caddy` | Public reverse proxy and TLS |

Supabase is pinned to `self-hosted/v0.8.6`, with the deployment recording its exact upstream commit.

Optional services such as Studio, Realtime, Storage, Functions, image processing and connection pooling are disabled.

### Public and internal services

Caddy is the only service publishing public host ports:

- TCP 80.
- TCP 443.

The Supabase API gateway is bound to `127.0.0.1:8000` on the host. PostgreSQL and the other internal services are not publicly published.

Caddy routes application requests to Salon POS and authentication or REST API requests to the internal gateway.

The production EC2 environment uses a Let's Encrypt production certificate.

The local runtime configuration retains its staging default. Production TLS was enabled on the deployed instance through the deployment script.

## 6. Application image

The EC2 instance runs x86_64 Linux. Images built on Apple Silicon must target `linux/amd64`.

From the repository root:

```bash
docker buildx build \
  --platform linux/amd64 \
  --load \
  -t salon-pos:prod \
  --build-arg VITE_SUPABASE_URL=<public-supabase-url> \
  --build-arg VITE_SUPABASE_PUBLISHABLE_KEY=<publishable-key> \
  .
```

Check the image architecture:

```bash
docker image inspect salon-pos:prod \
  --format '{{.Os}}/{{.Architecture}}'
```

Expected output:

```text
linux/amd64
```

The image is transferred to EC2 using an SSM port-forwarding workflow rather than a public container registry.

The transfer procedure verifies the SHA256 checksum, archive integrity and image architecture before loading the image.

Production secrets are supplied at runtime and are not intentionally embedded in the application image.

## 7. Deployment scripts and runtime files

The runtime deployment files are located under:

```text
infrastructure/aws/runtime/
```

| File | Purpose |
|---|---|
| `.env.example` | Runtime environment variable names and placeholders |
| `Caddyfile` | Reverse proxy and security header configuration |
| `deploy.sh` | Host-side deployment and verification operations |
| `docker-compose.salon.yml` | Salon POS deployment overrides |

The deployment script is installed on EC2 at:

```text
/data/deploy/deploy.sh
```

Its supported operations include:

- `preflight`
- `init`
- `show-public`
- `receive-image`
- `render-env`
- `up`
- `migrate`
- `demo-user`
- `verify`
- `tls`
- `status`

The script generates Supabase secrets on the server using the official Supabase tooling. Server-side secret files are stored under `/data/secrets` with restricted permissions.

The demo account credentials are also stored on the instance in a protected file. They must never be committed to this repository.

For the operational procedure and command examples, see [Deployment](../../docs/deployment.md) and [Operations](../../docs/operations.md).

## 8. Deployment verification

The deployment script provides a verification command:

```bash
sudo /data/deploy/deploy.sh verify
```

The recorded deployment verification result is:

**38 checks passed, 0 failed.**

The checks cover container health, optional service status, network exposure, HTTP/HTTPS behaviour, authentication configuration, restricted administrative endpoints, anonymous access, secret file permissions and application container hardening.

This is a deployment verification procedure, not an independent security audit or penetration test.

## 9. Terraform files

| File | Purpose |
|---|---|
| `versions.tf` | Terraform and AWS provider constraints |
| `main.tf` | Provider, lookups, network, security group, IAM, storage, EC2 and Elastic IP |
| `variables.tf` | Typed input variables and validation |
| `outputs.tf` | Infrastructure outputs and SSM commands |
| `terraform.tfvars.example` | Example configuration without real account values |
| `templates/user-data.sh.tftpl` | EC2 host bootstrap |
| `runtime/` | Application deployment and runtime configuration |

The Terraform configuration uses:

- Terraform `>= 1.9.0`.
- AWS provider `~> 6.0`.
- A local Terraform state file.
- No configured remote backend.

The `.terraform.lock.hcl` file should be version-controlled to preserve provider selections.

Terraform state, real variable files and plan files must remain outside Git. State files should be treated as sensitive infrastructure data and backed up securely.

## 10. Terraform workflow and state management

Run Terraform commands from this directory.

Initialize the working directory:

```bash
terraform init
```

Format and validate the configuration:

```bash
terraform fmt -check
terraform validate
```

Review the proposed changes:

```bash
terraform plan
```

**Important state requirement:**

The deployed environment is associated with its existing Terraform state. The state file is intentionally excluded from Git.

Do not run `terraform apply` from a fresh clone or a directory without the matching state and a deliberate reconciliation procedure. Doing so could produce a plan that does not correctly represent the existing AWS resources.

Before modifying the infrastructure:

1. Confirm the AWS identity and region.
2. Confirm that the correct Terraform state is available.
3. Inspect the complete plan.
4. Check for unexpected replacements or deletions.
5. Confirm the cost implications.
6. Obtain explicit owner approval before applying changes.

Never use `-auto-approve` for an infrastructure change.

The AWS account must remain on the existing Free Plan. Do not run `aws freetier upgrade-account-plan`.

## 11. Cost management

The environment was deployed under an AWS Free Plan account using promotional credits.

The main cost drivers include:

- Continuous EC2 instance runtime.
- EBS volume capacity.
- Public IPv4 address allocation.
- Data transfer and any applicable additional usage.
- Applicable taxes.

Actual charges depend on AWS pricing, region, usage and applicable taxes. Promotional credits must not be treated as a guarantee that every charge will be covered.

The current demonstration is intentionally kept running for portfolio evaluation. It has no automatic shutdown or cleanup mechanism.

Monitor AWS billing and promotional credit balances regularly.

See [Cost Management](../../docs/costs.md).

## 12. Security considerations

The deployment includes the following controls:

- Public application access restricted to HTTP and HTTPS.
- SSH disabled at both the network and host levels.
- Session Manager for administrative access.
- An EC2 role limited to Systems Manager core permissions.
- IMDSv2 required with metadata hop limit 1.
- Encrypted EBS volumes.
- PostgreSQL and internal APIs not publicly published.
- Server-side secrets stored separately from application images.
- Supabase public sign-up and anonymous access disabled.
- Caddy security headers and HTTPS.
- Application container running as a non-root user with a read-only root filesystem.

The Terraform state file must be protected. It is not a public artifact and must never be committed to the repository.

Known limitations include the absence of a WAF, centralized SIEM, automated backup workflow and independent penetration testing.

See [Security](../../docs/security.md).

## 13. Cleanup and resource lifecycle

The demonstration environment remains deployed until the owner decides to remove or modify it.

There is no scheduled shutdown, automatic expiration or automated resource cleanup.

Before destroying the infrastructure:

1. Review the current application and data retention requirements.
2. Take and verify any required database backup outside the resources being destroyed.
3. Confirm the correct Terraform state and AWS identity.
4. Review `terraform plan -destroy` in full.
5. Confirm the resources and data that would be removed.
6. Obtain explicit owner approval.

Destroying infrastructure may permanently remove the application environment and persistent data. Do not run `terraform destroy` without a verified backup and an explicit decision to decommission the deployment.

After cleanup, verify that no project resources or billable dependencies remain.

---

For the complete project documentation, see the repository's [main README](../../README.md).
