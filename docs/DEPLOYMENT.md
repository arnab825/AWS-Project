# Deployment Guide

> **Implementation Status:** `infrastructure/template.yaml` and `scripts/deploy_frontend.ps1` are implemented. Live AWS provisioning is executed by Developer 2 in an AWS account.

## 1. Prerequisites
- AWS Account with IAM permissions for CloudFormation, Lambda, API Gateway, DynamoDB, Cognito, S3, CloudFront, SES, and CloudWatch.
- AWS CLI v2 (`aws configure`) and AWS SAM CLI (`sam --version`).
- Node.js 20+ (for compiling Tailwind CSS v4 prior to S3 upload).

## 2. Planned Deployment Steps (Phase 7 & 10)

1. **Build Frontend Assets:**
   ```powershell
   npm run css:build
   ```
2. **Validate & Build SAM Application:**
   ```powershell
   sam validate -t infrastructure/template.yaml
   sam build -t infrastructure/template.yaml
   ```
3. **Deploy Backend & Core Infrastructure:**
   ```powershell
   sam deploy --guided --stack-name exam-system-dev
   ```
   This provisions:
   - Cognito User Pool, App Client, and Groups (`Admin`, `Teacher`, `Student`)
   - DynamoDB tables (`Users`, `Exams`, `Questions`, `Attempts`, `Results`, `AuditLogs`)
   - Lambda functions with least-privilege IAM roles
   - API Gateway REST API with Cognito Authorizer
   - CloudWatch Log Groups
4. **Configure Amazon SES:**
   - Verify sender email address / domain in SES (`SES_SENDER_EMAIL`).
   - Request production access if sending to unverified student emails.
5. **Deploy Frontend to S3 & CloudFront:**
   - Update `frontend/js/config.js` with `API_BASE_URL`, `COGNITO_USER_POOL_ID`, and `COGNITO_APP_CLIENT_ID`.
   - Sync `frontend/` to the S3 hosting bucket and invalidate CloudFront cache.

## 3. Rollback Procedure
- **Backend / Infra:** `aws cloudformation rollback-stack` or `sam deploy` with previous Git commit tag.
- **Frontend:** Restore previous S3 object version and create a CloudFront invalidation (`/*`).
