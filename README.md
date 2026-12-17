# Salon POS

A multilingual point-of-sale application for hair salons, deployed on AWS using Docker, Terraform and a self-hosted Supabase backend.

The project demonstrates the deployment and operation of a containerized business application, including cloud infrastructure provisioning, database security, controlled administrative access, TLS configuration and deployment verification.

**Live demo:** [https://54-224-119-67.sslip.io](https://54-224-119-67.sslip.io)

## Try the live demo

**Application:** [https://54-224-119-67.sslip.io](https://54-224-119-67.sslip.io)

A shared demo account is available for recruiters and reviewers:

- **Email:** `demo@example.com`
- **Password:** Request the demo password from the project owner through LinkedIn.

Public self-registration is disabled. The demo account has no administrator privileges.

**Please note:**

- This is a shared demonstration account. All visitors use the same synthetic demo data.
- Records can be created, edited and deleted. Changes made by one visitor may be visible to subsequent visitors.
- Please do not enter personal, confidential or real business information.
- Demo data is not automatically reset.


**Deployment note:** The public demo currently runs the previously validated AWS image. The independent source changes in this repository have been build-tested locally but have not yet been deployed to AWS.

> **Demo notice:** This is a shared, editable demonstration environment using synthetic data. Visitors can create and modify demo records. Do not enter personal, confidential or real business information.

## Overview

Salon POS provides a practical environment for managing day-to-day hair salon operations.

Main application capabilities include:

- Company profile management.
- Customer management.
- Product and service catalog.
- Sales and transaction management.
- Rectification documents.
- Business reports.
- Multilingual interface: Spanish, English, Portuguese (Brazil) and Portuguese (Portugal).

The application is built with React and TypeScript and uses Supabase authentication and PostgreSQL for backend functionality.

## Technology stack

| Area | Technologies |
|---|---|
| Frontend | React 19, TypeScript |
| Application framework | TanStack Start |
| Styling | Tailwind CSS |
| Runtime | Node.js |
| Backend | Self-hosted Supabase |
| Authentication | Supabase Auth |
| Database | PostgreSQL |
| Data API | PostgREST |
| Containers | Docker, Docker Compose |
| Reverse proxy and TLS | Caddy |
| Cloud infrastructure | AWS EC2, VPC, EBS, Elastic IP |
| Infrastructure as Code | Terraform |
| Administration | AWS Systems Manager Session Manager |
| Image platform | Linux AMD64 |

## Cloud architecture

The application is deployed on a single AWS EC2 instance in `us-east-1`.

The deployment uses a dedicated VPC, a public subnet, an Internet Gateway, an Elastic IP and an encrypted EBS data volume mounted at `/data`.

```mermaid
flowchart TB
    U[Internet users] -->|HTTPS 443| C[Caddy reverse proxy]
    U -->|HTTP 80 redirect| C

    C -->|Application traffic| APP[Salon POS container]
    C -->|Auth and REST API| GW[Supabase API Gateway]

    GW --> AUTH[Supabase Auth]
    GW --> REST[PostgREST]
    REST --> DB[(PostgreSQL)]

    subgraph AWS["AWS - us-east-1"]
        subgraph EC2["EC2 - Ubuntu 24.04"]
            C
            APP
            GW
            AUTH
            REST
            DB
        end

        VOL[Encrypted EBS data volume]
        VOL --- EC2
        SSM[AWS Systems Manager]
        SSM -. Administrative access .-> EC2
    end
```

### Infrastructure and deployment characteristics

- Single EC2 instance running Ubuntu 24.04.
- Terraform-managed AWS infrastructure.
- Docker Compose-based application and backend services.
- Caddy as the only public application entry point.
- HTTPS with a production Let's Encrypt certificate.
- Supabase services isolated behind the internal API gateway.
- PostgreSQL is not exposed through a public host port.
- Administrative access through Systems Manager; SSH is disabled.
- Persistent application data and configuration stored under `/data`.
- Supabase self-hosted version pinned to `v0.8.6`.

This is a single-instance demonstration architecture, not a high-availability production design.

See [Architecture](docs/architecture.md) and [Deployment](docs/deployment.md) for details.

## Database and application security

The database schema is maintained through versioned SQL migrations in `supabase/migrations/`.

The implementation includes:

- Row Level Security (RLS) policies.
- User-scoped data access.
- Ownership validation.
- Atomic sale creation.
- Atomic rectification creation.
- Idempotency support for sale operations.
- Database-level validation and transaction integrity controls.
- Restricted execution permissions for internal database functions.

The deployed environment also uses:

- No public SSH access.
- Systems Manager administrative access.
- IMDSv2 enforcement.
- Encrypted EBS volumes.
- Protected server-side environment files.
- No production secrets embedded in the application image.
- Disabled public sign-up and anonymous access.
- A non-root application container with a read-only root filesystem.
- Restricted public access to the application and API gateway.

The database hash-chain mechanism is an integrity feature; it is not a guarantee of legal compliance or tamper-proof storage.

See [Security](docs/security.md) for the full security design and its limitations.

## Deployment verification and testing

The deployment includes a scripted verification procedure covering infrastructure, container health, network exposure, authentication configuration and application availability.

**Latest deployment verification: 38 checks passed, 0 failed.**

Manual application testing has covered:

- Company profile creation.
- Customer creation.
- Product catalog entry.
- Sale creation.
- Ticket printing workflow.

The final ticket printing outcome has not yet been recorded as a confirmed test result.

These checks are not a substitute for a penetration test, independent security audit or production acceptance test.

See [Testing](docs/testing.md) for the verification scope and results.

## Repository structure

```text
.
├── docs/
│   ├── architecture.md
│   ├── deployment.md
│   ├── security.md
│   ├── operations.md
│   ├── costs.md
│   ├── testing.md
│   └── decisions.md
├── infrastructure/
│   └── aws/
│       ├── main.tf
│       ├── variables.tf
│       ├── outputs.tf
│       ├── versions.tf
│       ├── templates/
│       └── runtime/
├── public/
├── src/
├── supabase/
│   ├── migrations/
│   └── config.toml
├── Dockerfile
├── compose.yaml
├── .dockerignore
├── .env.example
└── README.md
```

Legacy SQL files and local development artifacts are not part of the production migration path.

## Local development

### Prerequisites

- Bun.
- Docker Desktop.
- A local Supabase environment configured for the application.

Install dependencies:

```bash
bun install
```

Create a local environment file from the example:

```bash
cp .env.example .env.local
```

Configure the required local Supabase URL and publishable key in `.env.local`.

Start the development server:

```bash
bun run dev
```

Build the application:

```bash
bun run build
```

Refer to `package.json` for the available project scripts.

### Docker image

The browser-facing Supabase URL and publishable key are supplied as build arguments:

```bash
docker build -t salon-pos:local \
  --build-arg VITE_SUPABASE_URL=<public-supabase-url> \
  --build-arg VITE_SUPABASE_PUBLISHABLE_KEY=<publishable-key> .
```

The local `compose.yaml` runs the application on `127.0.0.1:8082` and connects it to the local Supabase Docker network.

The server-side `SUPABASE_SERVICE_ROLE_KEY` is provided at runtime and must never be included in the image.

For deployment to the current AWS x86_64 environment from an Apple Silicon Mac, build for the target platform:

```bash
docker buildx build \
  --platform linux/amd64 \
  --load \
  -t salon-pos:prod .
```

See [Deployment](docs/deployment.md) and `infrastructure/aws/README.md` for the deployment procedure.

## Cost management

The AWS environment was deployed under an AWS Free Plan account using promotional credits.

The project prioritizes controlled resource usage and avoids relying on paid managed services where they are not required for the demonstration.

Promotional credits are not a guarantee that every charge, tax or future usage will be covered.

The instance remains subject to manual cost and credit monitoring. There is no automatic shutdown or cleanup mechanism.

See [Cost Management](docs/costs.md).

## Operational limitations and future improvements

The current deployment intentionally prioritizes a working, understandable demonstration over production-scale infrastructure.

Known limitations include:

- Single EC2 instance and single Availability Zone.
- No automatic high-availability failover.
- No automated database backup and restore workflow.
- No automatic demo-data reset.
- Shared and editable demo account.
- No Web Application Firewall.
- No centralized SIEM or advanced monitoring platform.
- No independent penetration test.
- Manual application image transfer and deployment.

Potential future improvements are documented in the architecture decision records.

## Technical documentation

| Document | Description |
|---|---|
| [Architecture](docs/architecture.md) | Application and AWS architecture |
| [Deployment](docs/deployment.md) | Infrastructure and application deployment |
| [Security](docs/security.md) | Security controls and limitations |
| [Operations](docs/operations.md) | Operational procedures and troubleshooting |
| [Costs](docs/costs.md) | Cost management and resource considerations |
| [Testing](docs/testing.md) | Deployment verification and application tests |
| [Architecture Decisions](docs/decisions.md) | Technical decisions and trade-offs |
| [AWS Infrastructure](infrastructure/aws/README.md) | Terraform implementation and infrastructure details |

---

**Project focus:** Cloud infrastructure, Infrastructure as Code, containerization, database security, deployment automation and operational documentation.
