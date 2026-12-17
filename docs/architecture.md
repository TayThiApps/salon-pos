# Salon POS — Architecture

## 1. Overview

Salon POS is a web-based point-of-sale application designed for a hair salon.

It combines a React and TypeScript frontend with a self-hosted Supabase backend, deployed using Docker Compose on a single AWS EC2 instance. Infrastructure is provisioned with Terraform.

## 2. High-level architecture

```mermaid
flowchart TB
    U[Public users] -->|HTTPS 443 / HTTP 80| C[Caddy reverse proxy]
    C -->|Application routes| APP[Salon POS container]
    C -->|Auth and REST routes| GW[Envoy API Gateway]
    APP -->|Internal API requests| GW
    GW --> AUTH[Supabase Auth]
    GW --> REST[PostgREST]
    REST --> DB[(PostgreSQL)]
    ADMIN[Administrator] -->|AWS Systems Manager| EC2[EC2 instance]

    subgraph AWS["AWS — us-east-1"]
        subgraph INSTANCE["Single EC2 instance"]
            C
            APP
            GW
            AUTH
            REST
            DB
        end
    end
```

## 3. AWS infrastructure

- Region: us-east-1.
- VPC CIDR: 10.60.0.0/16.
- One public subnet in a single Availability Zone.
- Internet Gateway and public route.
- One EC2 instance: m7i-flex.large, Ubuntu Server 24.04 LTS, x86_64.
- Elastic IP associated with the instance.
- Encrypted gp3 root volume: 20 GiB.
- Encrypted gp3 data volume: 20 GiB, mounted at `/data`.
- IAM instance role with `AmazonSSMManagedInstanceCore`.
- IMDSv2 required.
- SSH access disabled.

The deployment uses a single instance and a single Availability Zone. It is not a high-availability architecture.

## 4. Application and backend

Application technologies:

- React 19.
- TypeScript.
- TanStack Start.
- Node.js runtime.
- Tailwind CSS.

Backend services:

- Supabase Auth for authentication.
- PostgreSQL for persistent data.
- PostgREST for database REST access.
- Envoy as the API gateway.
- Caddy for reverse proxy and TLS termination.

Services communicate over the internal Docker network.

## 5. Network exposure

Only the following public ports are exposed:

| Port | Purpose |
|---|---|
| TCP 80 | HTTP and certificate validation; redirects to HTTPS |
| TCP 443 | HTTPS application access |

The Supabase gateway is bound to `127.0.0.1:8000` on the EC2 host.

PostgreSQL is not published on a public interface.

Administration is performed through AWS Systems Manager Session Manager.

## 6. Persistent data

The separate EBS data volume is mounted at `/data`.

It stores:

- PostgreSQL persistent data.
- Supabase configuration.
- Runtime secrets.
- Caddy certificate and configuration data.
- Deployment files and transferred application image.

The data volume is encrypted and independent of the EC2 root volume.

There is currently no automated backup or disaster recovery process.

## 7. Database model

Main application tables:

- `profiles`
- `user_roles`
- `clients`
- `products`
- `invoice_counters`
- `transactions`
- `transaction_lines`

Row Level Security (RLS) restricts authenticated users to their own records, with explicitly defined administrative policies.

Issued transactions are immutable. Corrections are represented by separate rectification documents.

PostgreSQL functions create sales and rectifications atomically, so document records and their lines are committed together.

Sale creation also uses an idempotency identifier to handle retries.

## 8. Deployment architecture

The Docker image is built on the developer's Apple Silicon Mac for `linux/amd64`, matching the EC2 instance architecture.

The image is transferred through an AWS Systems Manager port-forwarding session. Its SHA256 checksum and architecture are verified before loading it on the instance.

This deployment workflow does not require a public container registry.

## 9. Architecture limitations

The current deployment prioritizes simplicity and controlled costs.

Known limitations:

- Single EC2 instance.
- Single Availability Zone.
- No load balancer or automatic scaling.
- No managed database service.
- No automated backups.
- No automatic instance shutdown.
- Shared editable demo account.
- No automated demo-data reset.

These limitations are documented rather than presented as implemented capabilities.
