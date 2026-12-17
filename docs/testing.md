# Salon POS — Testing and Validation

## 1. Testing strategy

Testing is divided into two categories:

- Infrastructure and deployment verification.
- Manual application functional testing.

The objective is to validate both the deployed environment and the main application workflows.

## 2. Infrastructure verification

The deployment includes a verification script:

```bash
sudo /data/deploy/deploy.sh verify
```

The completed deployment verification reported:

| Result | Count |
|---|---:|
| Passed | 38 |
| Failed | 0 |

The checks cover:

- Required containers running.
- Optional services disabled.
- Expected network port exposure.
- Envoy gateway bound to loopback.
- HTTPS application response.
- HTTP redirect to HTTPS.
- Administrative routes blocked.
- Authentication health endpoint.
- Public sign-up rejected.
- Anonymous database access restrictions.
- Absence of unintended administrative users and roles.
- Application runtime user and filesystem restrictions.
- Secret file permissions and configuration.

These checks validate the deployed configuration. They are not a full penetration test.

## 3. Application functional testing

A manual functional smoke test was performed using synthetic demonstration data.

The following workflows were exercised:

| Workflow | Result |
|---|---|
| Company profile creation | Tested |
| Customer creation | Tested |
| Product catalog entry | Tested |
| Sale creation | Tested |
| Ticket printing workflow | Tested; final print result not yet recorded |

No real customer or business data should be used in portfolio demonstrations.

## 4. Authentication and access checks

The deployment verification confirmed:

- Public sign-up is disabled.
- Anonymous database access is restricted.
- Administrative API routes are blocked at the reverse proxy.
- The demo account does not have an administrative role.

The demo account is shared and editable. Visitors may modify its synthetic demonstration data.

## 5. Deployment checks

The deployed environment was checked for:

- Container health.
- Public HTTPS access.
- HTTP-to-HTTPS redirection.
- Expected internal service connectivity.
- Runtime configuration.
- Application container restrictions.

The application was opened successfully through its public HTTPS endpoint.

## 6. Test environment

The functional application tests were performed against the deployed AWS demonstration environment.

Infrastructure verification was executed on the EC2 instance.

The environment consists of a single EC2 instance running the application and the required Supabase services.

## 7. Known testing limitations

The current testing scope does not include:

- Automated browser end-to-end testing.
- Load or stress testing.
- Independent penetration testing.
- Formal disaster recovery testing.
- Automated backup restoration tests.
- Automated demo-data reset validation.
- Multi-user concurrency testing.

These areas remain potential improvements.

## 8. Test evidence and reproducibility

The deployment verification can be repeated using the deployment script.

Manual functional tests should be repeated after significant application changes.

Before publishing new releases, review:

1. Infrastructure verification results.
2. Application authentication.
3. Customer and catalog workflows.
4. Sale creation.
5. Ticket generation and printing.
6. Public application availability.

## 9. Validation summary

The deployed infrastructure passed all 38 checks in the recorded verification run.

The application has also undergone an initial manual functional smoke test covering company profile, customer, catalog, sale and ticket-printing workflows.

The result of the final physical or PDF print operation remains to be confirmed.
