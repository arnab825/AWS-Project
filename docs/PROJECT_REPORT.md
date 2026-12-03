# MCA Project Report: Serverless Online Examination and Result Processing System

> **Document Status:** Initial Phase 1 Report Structure. Implementation, Testing, and Results sections will be populated with actual outputs as Phases 2–10 are completed.

---

## 1. Abstract
Educational institutions increasingly require reliable, scalable online examination platforms capable of handling concurrent student traffic during scheduled assessments without the operational burden of managing dedicated servers. This project presents a **Serverless Online Examination and Result Processing System** built on Amazon Web Services (AWS) using a three-tier serverless architecture. The frontend is implemented using framework-free HTML5, Tailwind CSS v4, and Vanilla JavaScript hosted on Amazon S3 and delivered via Amazon CloudFront. Backend business logic is executed on AWS Lambda using Python 3.x behind Amazon API Gateway with Amazon Cognito JWT authorization. Persistent data is stored in Amazon DynamoDB using conditional writes to guarantee attempt integrity and idempotent evaluation, while Amazon SES delivers automated result notifications and Amazon CloudWatch provides observability.

## 2. Introduction
Traditional web-based examination systems rely on monolithic or container-hosted servers that sit idle between exam cycles and struggle under sudden concurrency spikes when hundreds of students start or submit exams simultaneously. A serverless architecture eliminates idle compute costs and scales automatically per request.

## 3. Problem Statement
1. Manual or server-bound examination systems suffer from provisioning overhead, single points of failure, and concurrency bottlenecks.
2. Client-side exam timers and answer keys expose assessments to tampering if not backed by server-authoritative validation.
3. Institutions need clear role separation between Administrators, Faculty/Teachers, and Students with auditable workflows.

## 4. Objectives
- Design and implement a framework-free, responsive web application for Students, Teachers, and Administrators.
- Build a server-authoritative examination engine with timed attempts, auto-save, expiry enforcement, and idempotent evaluation.
- Implement least-privilege serverless infrastructure using AWS SAM, Cognito, API Gateway, Lambda, DynamoDB, SES, and CloudWatch.
- Validate correctness, security, and concurrency under simulated load (50–100 users).

## 5. Existing System
Existing systems typically require always-on VMs (EC2/VPS) with relational databases, manual scaling, and coupled frontend-backend deployments. Many academic prototypes also store correct answers or timers solely in browser state, creating security vulnerabilities.

## 6. Proposed System
The proposed system decouples static presentation (S3 + CloudFront), stateless APIs (API Gateway + Python Lambda), and managed NoSQL storage (DynamoDB). Answer keys never leave the backend, deadlines are enforced server-side, and teacher accounts require explicit admin approval.

## 7. Feasibility Study
- **Technical Feasibility:** Built on mature AWS managed services and standard Python 3.12 / ES6+ web technologies.
- **Economic Feasibility:** Pay-per-request serverless pricing (Lambda, DynamoDB On-Demand, S3, Cognito free tier) minimizes cost for academic/institutional usage.
- **Operational Feasibility:** Infrastructure as Code (AWS SAM) enables repeatable deployment by a two-developer team.

## 8. Requirements Analysis
Detailed in [`REQUIREMENTS.md`](./REQUIREMENTS.md).

## 9. System Architecture
Detailed in [`SYSTEM_ARCHITECTURE.md`](./SYSTEM_ARCHITECTURE.md).

## 10. Database Design
Detailed in [`DATABASE_SCHEMA.md`](./DATABASE_SCHEMA.md).

## 11. Module Descriptions
1. **Authentication & RBAC Module:** Cognito signup/login/reset, teacher approval workflow, profile management.
2. **Student Module:** Dashboard, instructions, distraction-free MCQ runner, timer, result viewer, report download.
3. **Teacher Module:** Exam lifecycle, scheduling, negative marking, question bank, submissions, analytics.
4. **Administrator Module:** User governance, teacher approvals, platform monitoring, audit logs.
5. **Examination & Evaluation Engine:** Server-authoritative start/expiry, conditional answer persistence, idempotent evaluation, SES email dispatch.

## 12. Implementation
The application is implemented across three decoupled layers:
- **Frontend (`frontend/`):** Framework-free HTML5, Tailwind CSS v4 (`css/output.css`), and Vanilla ES6+ modules (`auth.js` with in-memory token storage, `api.js` Fetch client, `app.js` hash router, and role-specific views for Auth, Profile, Admin, Teacher, Student Exam Runner, Results, and Analytics).
- **Backend (`backend/`):** Python 3.12 AWS Lambda handlers organized by domain (`common/`, `auth/`, `admin/`, `exams/`, `questions/`, `attempts/`, `results/`, `analytics/`), enforcing Cognito JWT claims, DynamoDB RBAC/ownership, conditional writes, idempotent evaluation, and SES email notifications.
- **Infrastructure (`infrastructure/template.yaml`):** AWS SAM template defining Cognito User Pool & Groups, 6 DynamoDB tables with GSIs, API Gateway with Cognito Authorizer, 8 least-privilege Lambda functions, private S3 + CloudFront OAC, and CloudWatch monitoring.

## 13. Testing
- **Automated Suite (`pytest` + `moto`):** 23 tests across `tests/unit/` and `tests/integration/` verifying RBAC, teacher approval gates, answer-key sanitization, server-authoritative timer expiry, negative marking, 10-thread concurrent submission idempotency, and DynamoDB failure recovery.
- **Load Test (`tests/load/load_test.py`):** Simulated 75 concurrent users (225 requests) with 0 errors, 33.36 req/s throughput, and 539.43 ms p50 latency against local `moto` DynamoDB. See `docs/TESTING.md` for full metrics and limitations.

## 14. Results
- All 23 unit and integration tests pass with zero failures.
- Tailwind CSS v4 compiles cleanly (`frontend/css/output.css`).
- Live AWS deployment outputs (`ApiBaseUrl`, `CognitoUserPoolId`, `CloudFrontDomainName`) are generated upon running `sam deploy` using `infrastructure/template.yaml`.

## 15. Limitations
- Subjective/descriptive essay grading is out of scope (MCQ-focused).
- Without EventBridge Scheduler, abandoned attempts are finalized upon resume/submission check rather than background cron.

## 16. Future Scope
- EventBridge Scheduler for automatic background finalization of abandoned attempts.
- AI-assisted question bank tagging and proctoring integrations.
- Multi-institution tenant isolation.

## 17. Conclusion
The Serverless Online Examination and Result Processing System demonstrates that a secure, scalable, and maintainable online MCQ assessment platform can be built using AWS serverless primitives without managing traditional application servers. By keeping authentication tokens out of `localStorage`, stripping answer keys from student payloads, and enforcing deadlines and idempotency via DynamoDB conditional writes, the system addresses both scalability and examination integrity.

## 18. References
1. AWS Serverless Application Model (SAM) Documentation
2. Amazon DynamoDB Best Practices & Conditional Writes
3. Amazon Cognito Developer Guide
4. Tailwind CSS v4 Documentation
