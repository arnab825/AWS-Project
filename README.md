# Serverless Online Examination and Result Processing System

An MCA academic project implementing a **three-tier serverless online MCQ examination, evaluation, and result processing platform** on AWS without managing traditional application servers.

> **Project Status:** All 10 development phases (Frontend, Python Lambda Backend, Examination Engine, Evaluation, Analytics, AWS SAM Infrastructure, Security/Concurrency Tests, and 75-User Load Benchmark) are implemented and verified locally. Live AWS hosting requires deploying `infrastructure/template.yaml` to an AWS account.

---

## Objectives

- Eliminate server provisioning and scaling overhead using AWS managed serverless services.
- Provide secure, role-based access for **Administrators**, **Teachers / Faculty**, and **Students** via Amazon Cognito.
- Guarantee examination integrity with server-authoritative timing, attempt IDs, deadline enforcement, idempotent submissions, and server-side evaluation.
- Deliver automated result processing, email notifications (Amazon SES), and downloadable CSV performance reports.

## Implemented Features

- **Authentication & RBAC:** Student and teacher registration, email verification, password reset, admin approval workflow for teachers (`PENDING_APPROVAL` → `ACTIVE`), Cognito JWT verification, in-memory token storage (no `localStorage`), and backend role/ownership enforcement.
- **Student Portal:** Dashboard, available exam browser, exam instructions, distraction-free MCQ exam runner, countdown timer, mark-for-review, auto-save, manual/expiry submission, and downloadable CSV result reports.
- **Teacher Portal:** Exam lifecycle management (`DRAFT`/`PUBLISHED`/`CLOSED`), scheduling, negative marking, question bank & randomization, submission review, and exam-level analytics (score distribution, pass rate, question accuracy).
- **Administrator Portal:** User management, teacher approval/rejection, account status control, platform-wide overview, and audit logs.
- **Server-Authoritative Examination Engine:** Server-calculated expiry timestamps, conditional DynamoDB writes, duplicate submission prevention, and objective evaluation without exposing answer keys to the client.

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | HTML5, Tailwind CSS v4 (CLI build), Vanilla JavaScript (ES6+ modules), Fetch API, Lucide Icons |
| **Backend** | Python 3.12, AWS Lambda, Boto3, JSON REST APIs |
| **Database** | Amazon DynamoDB (6 tables with GSIs) |
| **Auth & Security** | Amazon Cognito User Pools & Groups, API Gateway Cognito Authorizer, AWS IAM |
| **Hosting & Delivery** | Amazon S3, Amazon CloudFront (HTTPS via OAC) |
| **Notifications & Ops** | Amazon SES, Amazon CloudWatch, AWS SAM |

## Repository Structure

```text
├── frontend/               # HTML5, Tailwind CSS v4, Vanilla JS ES6+ modules
│   ├── css/                # input.css and compiled output.css
│   ├── js/                 # config.js, auth.js, api.js, ui.js, app.js, and views/
│   └── index.html          # Single-page entry point
├── backend/                # Python 3.12 Lambda handlers & shared utilities
│   ├── common/             # Config, responses, DynamoDB/audit helpers, JWT/RBAC, validators
│   ├── auth/               # Profile endpoints & Cognito PostConfirmation trigger
│   ├── admin/              # User management, teacher approvals, overview, audit logs
│   ├── exams/              # Exam CRUD & publishing
│   ├── questions/          # MCQ question bank management
│   ├── attempts/           # Server-authoritative exam engine
│   ├── results/            # Objective evaluator, SES emails, results & CSV reports
│   └── analytics/          # Teacher & exam-level analytics
├── infrastructure/         # AWS SAM template.yaml & least-privilege IAM docs
├── tests/                  # Unit, integration/concurrency, and 75-user load tests
├── docs/                   # Mandatory project documentation
└── scripts/                # Local preview & S3/CloudFront deployment scripts
```

---

## Step-by-Step Setup & Configuration Guide

### Prerequisites
- **Python 3.12+**
- **Node.js 20+ & npm** (used **only** for Tailwind CSS v4 CLI compilation)
- **AWS CLI v2** and **AWS SAM CLI** (required only when deploying to AWS)

### Step 1: Set Up the Python Environment
From the project root (`d:\AWS Project`):
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
```

### Step 2: Install & Build Tailwind CSS v4
```powershell
npm install
npm run css:build
```
*(Optional during active UI editing: run `npm run css:watch` in a separate terminal to auto-rebuild `frontend/css/output.css`.)*

### Step 3: Preview the Frontend Locally
Run from **any** directory inside the repository:
```powershell
npm run preview
```
Then open **`http://localhost:8080`** in your browser.
> Note: Before AWS deployment, the login screen displays a yellow banner reminding you to configure `frontend/js/config.js`.

### Step 4: Run Automated Tests & Load Benchmark
```powershell
# Run all 23 unit and integration tests (uses moto mocked DynamoDB)
.\.venv\Scripts\python.exe -m pytest -v

# Run the 75-user concurrent load benchmark
.\.venv\Scripts\python.exe tests/load/load_test.py --users 75
```

### Step 5: Deploy Backend Infrastructure to AWS (Developer 2)
1. Configure your AWS credentials (`aws configure`).
2. Copy `.env.example` to `.env` if needed for local reference:
   ```powershell
   Copy-Item .env.example .env
   ```
3. Validate, build, and deploy with AWS SAM:
   ```powershell
   sam validate -t infrastructure/template.yaml
   sam build -t infrastructure/template.yaml
   sam deploy --guided --stack-name exam-system-dev
   ```
4. Note the CloudFormation **Outputs** printed after deployment:
   - `ApiBaseUrl`
   - `CognitoUserPoolId`
   - `CognitoAppClientId`
   - `FrontendBucketName`
   - `CloudFrontDomainName`

### Step 6: Configure the Frontend for Your AWS Stack
Open `frontend/js/config.js` and fill in the values from Step 5:
```javascript
export const CONFIG = {
  APP_NAME: "ExamPulse",
  AWS_REGION: "ap-south-1", // Your deployment region
  COGNITO_APP_CLIENT_ID: "<CognitoAppClientId from SAM outputs>",
  API_BASE_URL: "<ApiBaseUrl from SAM outputs>",
};
```
*(Never place IAM access keys or secrets in `frontend/js/config.js`.)*

### Step 7: Deploy Frontend to S3 & CloudFront and Configure SES
1. Verify your sender email (`SesSenderEmail` parameter) in the **Amazon SES** console so result emails can be delivered.
2. Deploy the static frontend to S3 and invalidate CloudFront:
   ```powershell
   .\scripts\deploy_frontend.ps1 -BucketName "<FrontendBucketName>" -DistributionId "<CloudFrontDistributionId>"
   ```
3. Access the live application over HTTPS at `https://<CloudFrontDomainName>`.

### Step 8: Promote Your First Administrator Account
Self-registration only permits `STUDENT` and `TEACHER` accounts. To create the initial Administrator:
1. Register a normal account through the UI and verify its email.
2. In the **Amazon DynamoDB** console, open the `ExamSystem-Users-<env>` table, locate that user's `userId`, and update `role` to `"ADMIN"` and `status` to `"ACTIVE"`.
3. Optionally add the user to the `Admin` group in the Amazon Cognito User Pool.

---

## Documentation Index

All mandatory documentation is located in [`docs/`](./docs/README.md):
- [Requirements Specification](./docs/REQUIREMENTS.md)
- [System Architecture](./docs/SYSTEM_ARCHITECTURE.md)
- [Database Schema](./docs/DATABASE_SCHEMA.md)
- [API Documentation](./docs/API_DOCUMENTATION.md)
- [Role Permission Matrix](./docs/ROLE_PERMISSION_MATRIX.md)
- [Security Architecture](./docs/SECURITY.md)
- [Testing Strategy & Results](./docs/TESTING.md)
- [Deployment Guide](./docs/DEPLOYMENT.md)
- [AWS Account Setup & Cost Control](./docs/AWS_SETUP_AND_COST_CONTROL.md)
- [Team Responsibilities](./docs/TEAM_RESPONSIBILITIES.md)
- [Project Report](./docs/PROJECT_REPORT.md)
- [Changelog](./docs/CHANGELOG.md)
