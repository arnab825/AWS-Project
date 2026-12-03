# Requirements Specification

## 1. Functional Requirements

### 1.1 Authentication & User Management
- **FR-AUTH-01:** Users can register as Students or Teachers via Amazon Cognito.
- **FR-AUTH-02:** Teacher registrations start in `PENDING_APPROVAL` status and require Administrator approval before accessing exam management features.
- **FR-AUTH-03:** Users can log in, log out, request password reset codes, and reset passwords.
- **FR-AUTH-04:** Authenticated users can view (`GET /users/me`) and update (`PUT /users/profile`) their profile details (excluding role and approval status).
- **FR-AUTH-05:** Backend endpoints must validate Cognito JWT claims and verify user role/status from DynamoDB, never trusting client-submitted role headers or payload fields.

### 1.2 Student Module
- **FR-STU-01:** Student dashboard displays total, upcoming, available, and completed examinations, plus recent results.
- **FR-STU-02:** Students can read examination instructions, duration, total marks, and negative marking rules before starting.
- **FR-STU-03:** Starting an exam creates a server-authoritative attempt with `startedAt` and `expiresAt`.
- **FR-STU-04:** Students can navigate between questions, select/clear MCQ options, and mark questions for review.
- **FR-STU-05:** Answers are persisted automatically to the backend (`PUT /attempts/{attemptId}/answers`) and on manual/auto submission.
- **FR-STU-06:** A client-side countdown timer displays remaining time and triggers auto-submission upon expiry; the server enforces the authoritative deadline.
- **FR-STU-07:** Students can view only their own evaluated results and download individual result reports (CSV/PDF).

### 1.3 Teacher / Faculty Module
- **FR-TCH-01:** Approved teachers can view a dashboard with total, published, and draft exams, enrolled/attempted counts, and average scores.
- **FR-TCH-02:** Teachers can create, edit, delete (eligible draft/unattempted), publish, and unpublish examinations.
- **FR-TCH-03:** Teachers can configure schedule windows (`startTime`, `endTime`), duration, total marks, passing marks, negative marking, and question randomization.
- **FR-TCH-04:** Teachers can add, edit, and delete MCQ questions with options, correct answer, marks, negative marks, difficulty, and explanation.
- **FR-TCH-05:** Teachers can view submissions, student results, question-level difficulty/correctness analytics, and download exam reports.
- **FR-TCH-06:** Teachers can only manage examinations they own unless the caller has Administrator privileges.

### 1.4 Administrator Module
- **FR-ADM-01:** Admin dashboard displays platform-wide user counts, pending teacher approvals, active/total exams, and recent audit activity.
- **FR-ADM-02:** Administrators can approve or reject pending teacher accounts.
- **FR-ADM-03:** Administrators can activate or deactivate user accounts and manage user roles.
- **FR-ADM-04:** Administrators can monitor all examinations, view platform-wide results, and inspect audit logs.

### 1.5 Evaluation & Notification Engine
- **FR-EVL-01:** Evaluation runs exclusively server-side upon submission; correct answers are never returned to students during an active attempt.
- **FR-EVL-02:** Submissions are idempotent and protected against concurrent duplicate evaluation via DynamoDB conditional updates/transactions.
- **FR-EVL-03:** Upon result generation, Amazon SES sends a result summary email to the student.

---

## 2. Non-Functional Requirements

- **NFR-SEC-01 (Security):** HTTPS-only via CloudFront and API Gateway; no auth tokens in `localStorage`; least-privilege IAM roles per Lambda function.
- **NFR-REL-01 (Reliability):** Conditional DynamoDB writes prevent double-submission and race conditions.
- **NFR-PERF-01 (Performance):** API responses for exam start, answer save, and submission should complete within acceptable serverless latency targets (< 1.5s warm, documented cold-start behavior) for 50–100 concurrent simulated users.
- **NFR-SCAL-01 (Scalability):** Serverless compute (Lambda) and on-demand/provisioned DynamoDB scale automatically with concurrent exam traffic.
- **NFR-MNT-01 (Maintainability):** Framework-free ES6+ frontend modules and modular Python Lambda handlers with CloudWatch structured logging.
- **NFR-ACC-01 (Accessibility & UX):** Clean, responsive, high-contrast SaaS UI with distraction-free exam runner and clear loading/error/empty states.

---

## 3. User Requirements

| Role | Primary Goals |
| :--- | :--- |
| **Student** | Discover available exams, take timed MCQs without distraction, receive accurate instant/prompt results, and download reports. |
| **Teacher** | Author structured MCQ exams, control scheduling and grading rules, monitor student performance, and export class reports. |
| **Administrator** | Vet teacher registrations, govern user access/status, audit sensitive operations, and monitor platform health. |

---

## 4. System Requirements

### Development Environment
- Python 3.12+, `pytest`, `moto`, `boto3`
- Node.js 20+ & npm (for Tailwind CSS v4 CLI compilation only)
- Git, AWS CLI v2, AWS SAM CLI

### Runtime & Hosting Environment (AWS)
- Amazon S3 + CloudFront (Static frontend)
- Amazon API Gateway (REST API + Cognito Authorizer)
- AWS Lambda (Python 3.12 runtime)
- Amazon DynamoDB, Amazon Cognito, Amazon SES, Amazon CloudWatch
