# Salon POS — Security Architecture

## 1. Security objectives

The deployment follows a least-privilege approach and reduces unnecessary public exposure.

The main objectives are:

- Restrict administrative access.
- Minimize publicly exposed network services.
- Protect application and database credentials.
- Isolate application services inside the Docker network.
- Enforce authenticated access to application data.
- Reduce container privileges.
- Keep production secrets out of the application image and Git repository.

These controls reduce exposure but do not constitute a formal security certification or independent penetration test.

## 2. AWS identity and access management

The EC2 instance uses an IAM role attached through an instance profile.

The role includes:

- `AmazonSSMManagedInstanceCore`

This allows Systems Manager Session Manager administration without requiring SSH keys or inbound SSH access.

The instance role is intentionally limited to the permissions required for Systems Manager.

IMDSv2 is required, with a metadata hop limit of 1.

## 3. Network security

The EC2 Security Group permits inbound traffic only on:

| Protocol | Port | Source |
|---|---:|---|
| TCP | 80 | 0.0.0.0/0 |
| TCP | 443 | 0.0.0.0/0 |

SSH is not permitted.

Outbound traffic is restricted to TCP 80 and 443.

The instance is located in a public subnet but does not receive an automatically assigned public IP. Its Elastic IP is the intended public address.

The deployment has no private subnet or separate application/database tier.

## 4. Administrative access

Administrative access is performed through AWS Systems Manager Session Manager.

The following controls are applied:

- No SSH key pair is required.
- SSH is disabled and masked on the operating system.
- The Security Group does not allow inbound TCP 22.
- The instance role provides Systems Manager connectivity.

This reduces the need to expose remote administration ports to the internet.

## 5. Secrets management

Production secrets are generated on the EC2 instance using the official Supabase scripts.

Secret files are stored under `/data/secrets/`.

Directory and file permissions are restricted:

- Secrets directory: mode 700.
- Secret files: mode 600.

The application runtime environment is supplied through a protected environment file.

Production secrets are not intentionally included in:

- The Docker image.
- Terraform configuration.
- User-data scripts.
- Git commits.
- Public deployment output.

The publishable Supabase key is public by design. The service-role key and database credentials are private secrets and must never be exposed to browser code.

## 6. Docker container hardening

The Salon POS application container uses:

- A non-root runtime user.
- A read-only root filesystem.
- A temporary writable `/tmp` filesystem.
- Dropped Linux capabilities.
- `no-new-privileges`.
- Docker restart policy.

The container does not publish its own host port.

Only Caddy publishes ports 80 and 443.

## 7. Reverse proxy and TLS

Caddy terminates public TLS connections.

The deployment uses a Let's Encrypt production certificate.

HTTP requests are redirected to HTTPS.

The reverse proxy applies security headers, including:

- Strict-Transport-Security.
- X-Content-Type-Options.
- Referrer-Policy.
- X-Frame-Options.

HTTP/3 is disabled in the current configuration.

## 8. Supabase and database security

The Supabase gateway is bound to the EC2 loopback interface on port 8000.

PostgreSQL is not published on a public interface.

The deployment disables:

- Public account sign-up.
- Phone sign-up.
- Anonymous users.

Supabase administrative API routes are blocked at the reverse proxy.

The database applies Row Level Security to application tables.

Authenticated users are restricted to their own records, subject to the explicitly defined role policies.

Issued transactions are immutable through the application's database controls.

## 9. Verification

The deployment verification script checks:

- Expected running containers.
- Disabled optional services.
- Public and loopback port bindings.
- HTTPS response and HTTP redirect.
- Blocked administrative routes.
- Rejected public sign-up.
- Anonymous database access restrictions.
- Absence of the `ADMIN_PASSWORD` configuration.
- Application runtime user and read-only filesystem.
- Secret directory and file permissions.
- Expected environment file locations.

The completed verification reported 38 passed checks and zero failures.

This is deployment verification, not a complete security audit.

## 10. Known security limitations

The current deployment is a portfolio demonstration and has limitations:

- Single EC2 instance and single Availability Zone.
- No AWS WAF.
- No centralized security monitoring or SIEM.
- No automated vulnerability scanning pipeline.
- No automated backup or disaster recovery process.
- No independent penetration test.
- Shared editable demo account.
- No automated demo-data reset.
- No dedicated private database subnet.

These limitations are acknowledged and should be considered before production use with real customer data.

## 11. Security maintenance

Before future releases:

1. Review application and dependency updates.
2. Review Supabase release notes before upgrading the pinned version.
3. Validate Terraform plans before infrastructure changes.
4. Verify that secrets remain outside Git and container images.
5. Run the deployment verification script.
6. Review AWS permissions and resource exposure.

Security changes should be tested before being applied to the live environment.
