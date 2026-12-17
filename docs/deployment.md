# Salon POS — Deployment Guide

## 1. Deployment overview

The application is deployed on AWS using Terraform, Docker Engine, Docker Compose and a self-hosted Supabase backend.

The deployment targets a single Ubuntu 24.04 LTS EC2 instance in `us-east-1`.

The workflow separates infrastructure provisioning, host preparation, application image delivery, backend configuration and application startup.

## 2. Prerequisites

Development environment:

- macOS on Apple Silicon.
- Docker Engine and Docker Buildx.
- Bun and Node.js.
- AWS CLI configured with the required permissions.
- Terraform CLI.
- Access to the project repository.

AWS requirements:

- AWS account on the Free Plan.
- Existing promotional credits or an explicitly approved budget.
- EC2, Systems Manager and networking permissions.

Never commit credentials, real environment files, Terraform state or production secrets.

## 3. Infrastructure provisioning

Terraform configuration is located in `infrastructure/aws/`.

It provisions:

- VPC and public subnet.
- Internet Gateway and routing.
- Security Group.
- EC2 instance and IAM instance profile.
- Elastic IP.
- Encrypted EBS data volume.

The EC2 instance is configured for Systems Manager access. SSH is disabled.

The Terraform configuration uses a local state file. The state file must remain private and must not be committed to Git.

The deployment uses an existing instance type of `m7i-flex.large`.

## 4. Host bootstrap

The EC2 user-data script prepares the host.

It:

- Checks the instance architecture.
- Identifies and mounts the encrypted data volume at `/data`.
- Installs Docker Engine and the Compose plugin.
- Configures Docker log rotation.
- Enables unattended security updates without automatic reboot.
- Disables and masks SSH services.

Bootstrap does not deploy the application or expose production secrets.

## 5. Supabase installation

The deployment uses the official Supabase self-hosted Docker configuration.

Pinned release:

- Version: `self-hosted/v0.8.6`
- Commit: `d65dacdb74d173f73839c98c09d74ddcc88a6502`

Runtime configuration and secrets are stored on the EC2 instance under protected directories in `/data`.

Production secrets are generated on the instance using the official Supabase scripts.

The deployment intentionally runs only the required services:

- PostgreSQL database.
- Supabase Auth.
- PostgREST.
- Envoy API gateway.

Optional services such as Studio, Storage, Realtime and Supavisor are not enabled.

## 6. Application image build

The development Mac uses Apple Silicon (`arm64`), while the EC2 instance uses `x86_64`.

The application image must therefore target `linux/amd64`.

The image is built locally using Docker Buildx.

Before delivery, verify:

- Target architecture is `linux/amd64`.
- Image name is `salon-pos:prod`.
- No production secrets are included in image environment variables or build history.

## 7. Image transfer

The image is transferred through an AWS Systems Manager port-forwarding session.

A temporary receiver listens only on the EC2 loopback interface.

The deployment script verifies:

- SHA256 checksum.
- Gzip archive integrity.
- Expected image name.
- Linux operating system.
- AMD64 architecture.
- Absence of known secret names in image metadata.

The image is then loaded locally on the EC2 instance. No public container registry is required.

## 8. Runtime configuration and startup

Runtime environment files are stored under `/data/secrets/` with restricted file permissions.

The application uses the internal Supabase API gateway.

Caddy is the only service publishing public HTTP and HTTPS ports.

The deployment script validates the Compose configuration and expected port bindings before starting the services.

The application container runs as a non-root user, with a read-only root filesystem and dropped Linux capabilities.

## 9. Database migrations and demo account

The deployment applies the versioned SQL migrations in `supabase/migrations/`.

Migration execution records filenames and SHA256 checksums in the database. A changed checksum is rejected rather than silently reapplied.

The demo account is provisioned through the Supabase Auth administrative API.

Public sign-up and anonymous access are disabled.

Demo credentials are stored in a protected file on the EC2 instance and are not printed by the deployment script.

## 10. TLS and public access

Caddy initially uses the Let's Encrypt staging environment for validation.

After successful staging validation, production TLS is explicitly enabled.

The deployed application is available at:

https://54-224-119-67.sslip.io

HTTP redirects to HTTPS.

## 11. Deployment verification

The deployment script includes a read-only verification command.

The completed deployment reported:

- 38 checks passed.
- 0 checks failed.
- Six required containers running.
- Optional services disabled.
- HTTPS application response successful.
- HTTP redirect successful.
- Supabase administrative routes blocked.
- Public sign-up rejected.
- Anonymous database access restricted.
- Application running as non-root with a read-only root filesystem.

These checks validate the configured deployment. They are not a full penetration test or independent security audit.

## 12. Operational considerations

- Administration is performed through AWS Systems Manager Session Manager.
- SSH is disabled.
- PostgreSQL is not publicly exposed.
- Runtime secrets remain on the EC2 instance.
- Application services use Docker restart policies.
- No automatic instance shutdown is configured.
- No automated backup or restore schedule is configured.

The deployment should be reviewed before any infrastructure change or destruction.
