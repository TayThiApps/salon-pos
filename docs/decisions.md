# Salon POS — Architecture Decision Records

## 1. Purpose

This document records the main technical and architectural decisions made during the design and deployment of Salon POS.

Each decision includes its context, rationale and relevant trade-offs.

## 2. ADR-001: Single EC2 deployment

**Decision:** Deploy the application and its required backend services on a single EC2 instance.

**Context:**

The project is a portfolio demonstration with a limited operational budget.

**Rationale:**

- Keep the architecture understandable.
- Reduce infrastructure complexity.
- Simplify deployment and troubleshooting.
- Keep the application and backend services under one operational boundary.

**Trade-offs:**

- The environment has a single point of failure.
- There is no multi-AZ application availability.
- Scaling requires additional architectural work.
- Host maintenance can interrupt the application.

## 3. ADR-002: Self-hosted Supabase

**Decision:** Run the required Supabase services on the EC2 instance instead of using a managed Supabase project.

**Context:**

The application depends on Supabase Auth and PostgreSQL through PostgREST.

**Rationale:**

- Keep backend infrastructure under direct operational control.
- Demonstrate Docker-based service deployment.
- Avoid introducing another managed service dependency.
- Keep the demonstration environment consolidated.

**Trade-offs:**

- The owner is responsible for service operation and maintenance.
- Database backup and recovery require additional work.
- Security updates and version upgrades must be managed.
- The deployment has more operational responsibility than a managed backend.

## 4. ADR-003: AWS Systems Manager instead of SSH

**Decision:** Use AWS Systems Manager Session Manager for administrative access.

**Context:**

The EC2 instance requires remote administration without exposing SSH.

**Rationale:**

- Avoid public SSH access.
- Avoid managing SSH keys for routine administration.
- Use the EC2 instance role and Systems Manager.
- Keep administrative access separate from public application traffic.

**Trade-offs:**

- Administrative access depends on Systems Manager connectivity and IAM permissions.
- Operators need the appropriate AWS identity and permissions.

## 5. ADR-004: Docker image built for linux/amd64

**Decision:** Build the application image for the `linux/amd64` platform.

**Context:**

The development machine uses Apple Silicon, while the deployed EC2 environment uses x86_64.

**Rationale:**

- Ensure compatibility between the build machine and deployment target.
- Keep the image portable across the local build and AWS runtime environments.

**Trade-offs:**

- The build process must explicitly select the target platform.
- Local ARM64 images cannot be assumed to run natively on the EC2 host.

## 6. ADR-005: Transfer images through SSM port forwarding

**Decision:** Transfer the application image to EC2 without using a public container registry.

**Context:**

The project does not require a permanent image registry for this demonstration.

**Rationale:**

- Avoid an additional registry dependency.
- Keep the image transfer under owner control.
- Use an existing administrative access channel.

**Trade-offs:**

- Image delivery is a manual operational step.
- The transfer procedure is less convenient for frequent releases.
- A registry could be introduced if the deployment evolves.

## 7. ADR-006: Run only required Supabase services

**Decision:** Enable only the services required by the current application.

**Enabled services:**

- PostgreSQL database.
- Supabase Auth.
- PostgREST.
- API gateway.
- Caddy reverse proxy.
- Salon POS application.

**Disabled services:**

Optional services such as Studio, Realtime, Storage, Functions, image processing and connection pooling are not part of the active deployment.

**Rationale:**

- Reduce resource consumption.
- Reduce the exposed service surface.
- Simplify operations.
- Avoid running components the application does not currently require.

**Trade-offs:**

Features depending on disabled services are not available in this deployment.

## 8. ADR-007: Caddy as the public reverse proxy

**Decision:** Use Caddy as the only publicly exposed application entry point.

**Rationale:**

- Centralize HTTP and HTTPS handling.
- Automate certificate issuance and renewal.
- Route application and Supabase API traffic.
- Keep internal services off public host ports.

**Trade-offs:**

The reverse proxy becomes a critical component of public application availability.

## 9. ADR-008: Synthetic data and shared demo account

**Decision:** Provide a demonstration account using synthetic data.

**Context:**

The application must be accessible for portfolio evaluation without exposing real business or customer information.

**Rationale:**

- Demonstrate real application workflows.
- Avoid publishing production business data.
- Allow visitors to explore the application.

**Trade-offs:**

- The demo account is shared and editable.
- Visitors may modify demonstration records.
- There is no automatic data reset.
- The demo is not intended for confidential or production data.

## 10. ADR-009: No automatic shutdown

**Decision:** Keep the demonstration environment running until the planned review period.

**Context:**

The application should remain publicly accessible for portfolio evaluation.

**Rationale:**

- Provide continuous access to the demonstration.
- Avoid interrupting reviewers during the planned evaluation period.

**Trade-offs:**

- Infrastructure costs continue while resources remain active.
- The owner must monitor credits and billing.
- Cleanup requires a deliberate manual decision.

## 11. ADR-010: Database operations implemented as atomic RPCs

**Decision:** Implement sale creation and rectification through PostgreSQL functions executed transactionally.

**Rationale:**

- Keep related database changes atomic.
- Avoid partially created sales.
- Support idempotent sale creation.
- Preserve the original issued transaction when creating a rectification.

**Trade-offs:**

- Business logic is partly implemented in PostgreSQL.
- Database functions require careful validation and permission management.
- Schema changes must remain compatible with application code.

## 12. ADR-011: Single-AZ deployment accepted

**Decision:** Use one Availability Zone for the current demonstration.

**Context:**

The project prioritizes a working, understandable deployment over high availability.

**Rationale:**

- Reduce architectural complexity.
- Avoid introducing load balancing and multi-instance orchestration.
- Keep the deployment manageable within the portfolio scope.

**Trade-offs:**

- No automatic failover.
- An Availability Zone or instance failure can interrupt the service.
- Disaster recovery is not automated.

## 13. Future architectural considerations

Potential future improvements include:

- Automated database backups and restore testing.
- Automated demo-data reset.
- Centralized monitoring and alerting.
- Multi-AZ architecture.
- Automated image publishing and deployment.
- Infrastructure state management through a remote backend.
- Independent security and performance testing.

These improvements are not part of the currently deployed scope.
