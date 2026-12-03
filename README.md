# Serverless Online Examination and Result Processing System

An MCA academic project implementing a **three-tier serverless online MCQ examination, evaluation, and result processing platform** on AWS without managing traditional application servers.


> **Current Project Status:** Phase 1 (Repository Setup, Architecture, Schema, API Contract, and Tooling Foundation) is complete. Application modules (Phases 2–10) are documented as planned specifications until implemented.

---

## Objectives

- Eliminate server provisioning and scaling overhead using AWS managed serverless services.
- Provide secure, role-based access for **Administrators**, **Teachers / Faculty**, and **Students** via Amazon Cognito.
- Guarantee examination integrity with server-authoritative timing, attempt IDs, deadline enforcement, idempotent submissions, and server-side evaluation.
- Deliver automated result processing, email notifications (Amazon SES), and downloadable performance reports.

## Key Features (Planned & Specified)

- **Authentication & RBAC:** Student and teacher registration, admin approval workflow for teachers, Cognito JWT verification, and backend role/ownership enforcement.
- **Student Portal:** Dashboard, exam instructions, distraction-free MCQ exam runner, countdown timer, mark-for-review, auto-save, manual/expiry submission, and downloadable result reports.
- **Teacher Portal:** Exam lifecycle management (draft/publish/unpublish), scheduling, negative marking, question bank & randomization, submission review, and analytics.
- **Administrator Portal:** User management, teacher approval/rejection, account status control, platform-wide monitoring, and audit logs.
- **Server-Authoritative Examination Engine:** Server-calculated expiry timestamps, conditional DynamoDB writes, duplicate submission prevention, and objective evaluation without exposing answer keys to the client.

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | HTML5, Tailwind CSS v4 (CLI build), Vanilla JavaScript (ES6+), Fetch API, Lucide Icons |
| **Backend** | Python 3.12, AWS Lambda, Boto3, JSON REST APIs |
| **Database** | Amazon DynamoDB (Single-purpose tables with GSIs) |
| **Auth & Security** | Amazon Cognito User Pools & Groups, API Gateway Cognito Authorizer, AWS IAM |
| **Hosting & Delivery** | Amazon S3, Amazon CloudFront (HTTPS) |
| **Notifications & Ops** | Amazon SES, Amazon CloudWatch, AWS SAM |

## Repository Structure

```text
├── frontend/               # HTML5, Tailwind CSS v4, Vanilla JS modules
│   ├── css/                # input.css and compiled output.css
│   ├── js/                 # ES6+ API client, auth, and view modules
│   ├── pages/              # Role-specific and exam runner HTML views
│   └── assets/             # Static icons/images
├── backend/                # Python 3.x Lambda handlers & shared utilities
│   ├── common/             # Auth helpers, DynamoDB client, response/error utils
│   ├── auth/               # User profile & registration hooks
│   ├── exams/              # Exam CRUD & publishing
│   ├── questions/          # Question bank & MCQ management
│   ├── attempts/           # Exam engine (start, save, submit, evaluate)
│   ├── results/            # Result retrieval & report generation
│   ├── analytics/          # Teacher & exam-level analytics
│   └── admin/              # User management, teacher approval, audit logs
├── infrastructure/         # AWS SAM template.yaml & least-privilege IAM policies
├── tests/                  # Unit, integration (moto), and load tests
├── docs/                   # Mandatory project documentation
└── scripts/                # Local dev & deployment helper scripts
```

## Local Development Setup

### Prerequisites
- Python 3.12+
- Node.js 20+ & npm (used **only** for Tailwind CSS v4 CLI compilation)
- AWS CLI & AWS SAM CLI (for Phase 7+ AWS deployment)

### 1. Python Environment
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
```

### 2. Frontend Tailwind CSS v4 Build
```powershell
npm install
npm run css:build
# Or watch mode during development:
npm run css:watch
```

### 3. Environment Configuration
Copy `.env.example` to `.env` and populate values once AWS resources are provisioned:
```powershell
Copy-Item .env.example .env
```

## Documentation Index

All mandatory documentation is located in [`docs/`](./docs/README.md):
- [Requirements Specification](./docs/REQUIREMENTS.md)
- [System Architecture](./docs/SYSTEM_ARCHITECTURE.md)
- [Database Schema](./docs/DATABASE_SCHEMA.md)
- [API Documentation](./docs/API_DOCUMENTATION.md)
- [Role Permission Matrix](./docs/ROLE_PERMISSION_MATRIX.md)
- [Security Architecture](./docs/SECURITY.md)
- [Testing Strategy](./docs/TESTING.md)
- [Deployment Guide](./docs/DEPLOYMENT.md)
- [Team Responsibilities](./docs/TEAM_RESPONSIBILITIES.md)
- [Project Report](./docs/PROJECT_REPORT.md)
- [Changelog](./docs/CHANGELOG.md)
