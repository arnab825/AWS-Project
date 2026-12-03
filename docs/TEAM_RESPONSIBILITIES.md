# Team Responsibilities & Collaboration Contract

This project is developed collaboratively by two team members with clear separation between application logic/frontend (Developer 1) and AWS cloud infrastructure/deployment (Developer 2).

## 1. Ownership Matrix

| Area | Primary Owner | Secondary / Reviewer | Deliverables |
| :--- | :--- | :--- | :--- |
| **Frontend UI (HTML5, Tailwind CSS v4, Vanilla JS)** | Developer 1 | Developer 2 | `frontend/` pages, ES6+ modules, compiled CSS |
| **Python Lambda Business Logic** | Developer 1 | Developer 2 | `backend/` handlers, `common/` utilities, validation, evaluation engine |
| **API Contract & Integration** | Developer 1 | Developer 2 | `docs/API_DOCUMENTATION.md`, frontend `Fetch` integration |
| **Unit, Integration & Load Testing** | Developer 1 | Developer 2 | `tests/unit/`, `tests/integration/`, `tests/load/`, `docs/TESTING.md` |
| **AWS Infrastructure (SAM / IaC)** | Developer 2 | Developer 1 | `infrastructure/template.yaml`, `infrastructure/policies/` |
| **Cognito User Pool & Groups** | Developer 2 | Developer 1 | User Pool, App Client, Groups (`Admin`, `Teacher`, `Student`) |
| **DynamoDB Tables & GSIs** | Developer 2 | Developer 1 | Provisioned tables matching `docs/DATABASE_SCHEMA.md` |
| **API Gateway & Cognito Authorizer** | Developer 2 | Developer 1 | REST API routes, CORS, Cognito Authorizer wiring |
| **S3 + CloudFront + SES + CloudWatch** | Developer 2 | Developer 1 | Static hosting, HTTPS CDN, verified SES sender, log groups & alarms |
| **Project Documentation & Report** | Shared (Dev 1 leads app docs, Dev 2 leads deployment/infra docs) | Both | `docs/` |

## 2. Shared Integration Contract

Both developers must keep the following synchronized via Pull Requests:
1. **Environment Variable Names** (defined in `.env.example` and `infrastructure/template.yaml`):
   - `USERS_TABLE`, `EXAMS_TABLE`, `QUESTIONS_TABLE`, `ATTEMPTS_TABLE`, `RESULTS_TABLE`, `AUDIT_LOGS_TABLE`
   - `COGNITO_USER_POOL_ID`, `COGNITO_APP_CLIENT_ID`
   - `SES_SENDER_EMAIL`, `FRONTEND_ORIGIN`, `ENVIRONMENT`
2. **DynamoDB Key & GSI Names** (defined in `docs/DATABASE_SCHEMA.md`).
3. **API Routes, Request/Response JSON Shapes, and Error Codes** (defined in `docs/API_DOCUMENTATION.md`).

## 3. Git Workflow

- `main`: Protected branch containing verified, deployable releases.
- `dev`: Integration branch for tested features.
- Feature branches: `feat/<module>-<short-desc>` (e.g., `feat/frontend-auth`, `feat/infra-sam-tables`).
- All changes require a Pull Request and verification against unit tests / `sam validate` before merging.
