# AWS Account Setup, Cost Control & Pre-Deployment Checklist

## 1. Serverless Application Flow

```text
Browser → CloudFront / S3 (Static UI)
        → Cognito (Authentication & JWT)
        → API Gateway (REST API + Cognito Authorizer)
        → AWS Lambda (Python 3.12 Business Logic)
        → DynamoDB (Data) / SES (Result Emails) / CloudWatch (Logs & Alarms)
```

---

## 2. Before You Start: Account Setup and Cost Control

Follow these steps before provisioning AWS resources with `infrastructure/template.yaml`:

1. **Use an IAM User or Identity Center Role**
   - Do **not** use the AWS root user for daily development or deployment work.
   - Create a dedicated IAM User (or IAM Identity Center role) for each team member with least-privilege permissions.

2. **Enable MFA, Set a Monthly Budget & Note Your Region**
   - Enable **Multi-Factor Authentication (MFA)** on both the root account and all IAM users.
   - Create an **AWS Budgets** monthly cost budget with email alerts (e.g., \$5 threshold) and/or a CloudWatch billing alarm in `us-east-1`.
   - Record your chosen deployment region (e.g., `ap-south-1`) consistently across `samconfig.toml`, `.env`, and `frontend/js/config.js`.

3. **Tag Every Resource (`Project`, `Owner`)**
   - Tag all deployed resources with `Project=ExamPulse` and `Owner=<your-name>` (can be passed via `sam deploy --tags Project=ExamPulse Owner=Team`) so resources can be easily tracked and cleaned up after evaluation.

4. **Prefer Serverless Services & Clean Up Non-Serverless Resources**
   - This project intentionally uses pay-per-request serverless services (Lambda, DynamoDB `PAY_PER_REQUEST`, API Gateway, S3, CloudFront, Cognito) to avoid idle charges.
   - If you experiment with non-serverless or hourly-billed resources (such as NAT Gateways, SageMaker endpoints, vector stores, or notebooks), **delete them immediately after each session**.

5. **Verify Current AWS Pricing & Service Availability**
   - AWS pricing, Free Tier limits, and regional service availability change over time.
   - Always check the official AWS pricing pages and service documentation before deploying, and confirm required services (such as Amazon SES production access if sending to unverified emails) are enabled in your target region.
