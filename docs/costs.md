# Salon POS — Cost Management

## 1. Cost management objectives

The deployment is operated under a strict cost-control policy.

The objective is to keep the portfolio demonstration running using AWS promotional credits and eligible Free Plan benefits, without authorizing personal out-of-pocket spending.

Promotional credits are not a guarantee that every service, usage category or tax is covered.

AWS billing and credit balances must be reviewed regularly.

## 2. AWS account constraints

The project uses an AWS account on the Free Plan.

Operational constraints:

- Do not upgrade the account plan.
- Do not authorize personal payments for project resources.
- Use only available promotional credits and applicable Free Plan benefits.
- Review AWS billing before and after infrastructure changes.
- Stop and investigate unexpected charges or credit consumption.

## 3. Deployed infrastructure

The main resources contributing to project cost are:

| Resource | Configuration |
|---|---|
| EC2 | m7i-flex.large |
| Root EBS volume | 20 GiB gp3 |
| Data EBS volume | 20 GiB gp3, encrypted |
| Elastic IP | Associated with the running instance |
| VPC and subnet | Single VPC and public subnet |
| Internet Gateway | Public connectivity |
| Data transfer | Depends on actual traffic |
| CloudWatch and other services | Usage depends on enabled features |

The EC2 instance and storage are expected to be the principal recurring infrastructure costs.

## 4. Cost drivers

The main cost drivers are:

- EC2 instance runtime.
- EBS volume capacity and storage.
- Public IPv4 address allocation.
- Data transfer.
- Additional AWS services enabled in the future.

Actual charges depend on AWS pricing, region, resource state, traffic, applicable credits and taxes.

## 5. Promotional credits

The owner reported approximately USD 179 in available AWS promotional credits on 16 December 2026.

The reported expiry date was 28 February 2027.

This is a historical user-reported balance, not a live billing confirmation.

Always check the AWS Billing and Credits pages before making financial decisions.

## 6. Cost-control practices

The project follows these practices:

1. Keep optional infrastructure disabled unless explicitly needed.
2. Avoid unnecessary managed services.
3. Review Terraform plans before applying changes.
4. Review AWS billing and credit consumption regularly.
5. Avoid creating unnecessary snapshots, volumes or public resources.
6. Destroy resources only after an explicit review and approval.
7. Do not assume Free Plan eligibility means zero cost.

## 7. Runtime policy

The demo is intended to remain available until approximately 1 February 2027.

There is no automatic shutdown configured.

The owner must review the environment and decide whether to continue operating or explicitly approve cleanup.

## 8. Cleanup and resource review

Before destroying the environment:

- Review the Terraform destroy plan.
- Decide whether application data must be retained.
- Export any required database backup.
- Confirm the resources and data that will be deleted.
- Obtain explicit owner approval.

Destroying the infrastructure removes resources and can permanently delete the application data stored on its EBS volumes.

## 9. Financial limitations

This documentation does not represent a fixed monthly AWS quotation.

It does not guarantee that promotional credits cover all costs or taxes.

The deployment must not be expanded or kept running on the assumption that the remaining credits will necessarily cover future consumption.

The owner retains control over all spending and infrastructure changes.
