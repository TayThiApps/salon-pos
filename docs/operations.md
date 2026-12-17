# Salon POS — Operations Runbook

## 1. Purpose

This runbook describes the basic operational procedures for the deployed Salon POS environment.

The application runs on a single AWS EC2 instance using Docker Compose.

Administration is performed through AWS Systems Manager Session Manager.

## 2. Environment overview

- AWS region: `us-east-1`.
- EC2 instance: `i-0c7faff5130b69f6e`.
- Instance type: `m7i-flex.large`.
- Public endpoint: `https://54-224-119-67.sslip.io`.
- Persistent data mount: `/data`.
- Deployment directory: `/data/deploy`.
- Supabase configuration: `/data/supabase`.
- Protected secrets: `/data/secrets`.

The application and its backend services run as Docker containers.

## 3. Service status

From an SSM session on the EC2 instance:

```bash
sudo /data/deploy/deploy.sh status
```

To inspect running containers:

```bash
sudo docker ps
```

To inspect container health:

```bash
sudo docker compose ps
```

The expected running services are:

- salon-pos
- auth
- db
- api-gw
- rest
- caddy

Optional Supabase services are intentionally disabled.

## 4. Application verification

Run the deployment verification script:

```bash
sudo /data/deploy/deploy.sh verify
```

The completed deployment reported 38 passed checks and zero failures.

This command is intended for verification and does not replace a full security audit.

## 5. Logs and troubleshooting

Inspect application logs:

```bash
sudo docker logs --tail 100 salon-pos
```

Inspect database logs:

```bash
sudo docker logs --tail 100 supabase-db
```

Inspect authentication logs:

```bash
sudo docker logs --tail 100 supabase-auth
```

Inspect Caddy logs:

```bash
sudo docker logs --tail 100 supabase-caddy
```

Inspect the bootstrap log:

```bash
sudo tail -100 /var/log/salon-pos-bootstrap.log
```

When troubleshooting, check container health, available disk space, network connectivity and configuration before restarting services.

## 6. Persistent storage

The EBS data volume is mounted at `/data`.

Check the mount:

```bash
findmnt /data
```

Check available space:

```bash
df -h /data
```

Check Docker disk usage:

```bash
sudo docker system df
```

Do not remove Docker volumes or files under `/data` without first understanding their purpose.

## 7. Restarting services

The deployment uses Docker restart policies.

If a service requires a controlled restart, use the deployment configuration and inspect the resulting health status.

Avoid restarting the entire stack unnecessarily.

Never use destructive Docker cleanup commands against the production host without reviewing their impact.

## 8. Updating the application

The current workflow is:

1. Review and test application changes locally.
2. Build a new `linux/amd64` image.
3. Verify the image architecture and metadata.
4. Calculate and record its SHA256 checksum.
5. Transfer the image through an SSM port-forwarding session.
6. Verify the transferred archive.
7. Deploy using the existing Compose configuration.
8. Run the deployment verification script.
9. Test the public application.

Database migrations must be reviewed before deployment.

Do not assume application rollback automatically reverses database migrations.

## 9. TLS status

Check the TLS configuration:

```bash
sudo /data/deploy/deploy.sh tls status
```

Caddy manages the production certificate and its renewal.

Certificate and Caddy state are stored persistently under `/data/caddy`.

## 10. Administrative access

Use AWS Systems Manager Session Manager.

SSH is disabled and should not be enabled as a routine administration method.

Do not share or paste production credentials into terminal transcripts, chat messages or documentation.

## 11. Incident response

For an application outage:

1. Check the EC2 instance and Systems Manager connectivity.
2. Check Docker service status.
3. Inspect the affected container logs.
4. Check disk space and the `/data` mount.
5. Verify the reverse proxy and public HTTPS endpoint.
6. Identify the cause before applying changes.
7. Run the deployment verification script after recovery.

For suspected credential exposure, restrict access and rotate the affected credentials using the appropriate Supabase or AWS procedure.

## 12. Operational limitations

The current environment has no:

- Automated backup schedule.
- Automated disaster recovery.
- Centralized log aggregation.
- Automated alerting.
- Automatic instance shutdown.
- Automated demo-data reset.

The owner must manually monitor the environment and review its ongoing operational costs.
