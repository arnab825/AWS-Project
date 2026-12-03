# Changelog

All notable changes to the **Serverless Online Examination and Result Processing System** are documented in this file.

## [1.0.0] - Phases 9 & 10: Security, Concurrency, Load Testing & Final Docs (2026-12-03)

### Added
- Integration, concurrency, and failure-recovery test suite `tests/integration/test_security_concurrency.py` (10-thread concurrent submission idempotency, simulated DynamoDB outage & recovery, malformed JSON & unauthenticated checks).
- 50–100 user load test script `tests/load/load_test.py` with 75-user benchmark results recorded in `docs/TESTING.md`.
- Finalized `docs/TESTING.md` and `docs/PROJECT_REPORT.md` to reflect all implemented modules and verified test results.

## [0.6.0] - Phases 7 & 8: AWS SAM Infrastructure & Analytics (2026-12-03)

### Added
- Analytics Lambda handlers in `backend/analytics/handler.py` (`GET /analytics/teacher`, `GET /analytics/exams/{examId}`) with score distribution, pass percentage, and question-wise correctness metrics.
- Unit test suite `tests/unit/test_analytics.py` verifying analytics math and role/ownership enforcement.
- Teacher Analytics & Exam Reports UI in `frontend/js/views/analyticsViews.js` and live analytics metrics on `roleDashboards.js`.
- Complete AWS SAM IaC template `infrastructure/template.yaml` (Cognito User Pool & Groups, 6 DynamoDB tables + GSIs, API Gateway + Cognito Authorizer, 8 Python 3.12 Lambda functions with least-privilege IAM, S3 + CloudFront OAC, CloudWatch Alarm) and `scripts/deploy_frontend.ps1`.

## [0.5.0] - Phases 5 & 6: Examination Engine & Result Processing (2026-12-03)

### Added
- Server-authoritative examination engine in `backend/attempts/handler.py` (`POST /attempts/start`, `GET /attempts/{attemptId}`, `PUT /attempts/{attemptId}/answers`, `POST /attempts/{attemptId}/submit`) with question randomization/selection, answer-key stripping, conditional DynamoDB updates, expiry enforcement, and idempotent submission.
- Objective evaluation & Amazon SES notification in `backend/results/evaluator.py` with negative marking and per-question breakdown.
- Results & CSV report endpoints in `backend/results/handler.py` (`GET /results`, `GET /results/{resultId}`, `GET /exams/{examId}/results`, `GET /results/{resultId}/report`).
- Unit test suite `tests/unit/test_exam_engine.py` (3 passing tests covering sanitization, ownership, validation, expiry rejection, negative marking, idempotency, and result privacy).
- Distraction-free Student Exam Runner, countdown timer, question palette, auto-save, mark-for-review, and Results/CSV UI in `frontend/js/views/studentExamViews.js`.

## [0.4.0] - Phase 4: Examination Creation & Question Management (2026-12-03)

### Added
- Examination Lambda handlers in `backend/exams/handler.py` (`POST /exams`, `GET /exams`, `GET /exams/{examId}`, `PUT /exams/{examId}`, `DELETE /exams/{examId}`) with publish-requires-questions guard and attempt-safe deletion.
- Question Bank Lambda handlers in `backend/questions/handler.py` (`POST /exams/{examId}/questions`, `GET /exams/{examId}/questions`, `PUT /questions/{questionId}`, `DELETE /questions/{questionId}`) restricted to Teacher owners and Admins.
- Unit test suite `tests/unit/test_exams_questions.py` (4 passing tests covering pending teacher block, publish guard, student answer-key isolation, cross-teacher ownership, and attempt-safe deletion).
- Teacher examination and MCQ question bank UI in `frontend/js/views/teacherExamViews.js`, plus live exam counts in `roleDashboards.js`.

## [0.3.0] - Phase 3: User Roles & Dashboards (2026-12-03)

### Added
- Administrator Lambda handlers in `backend/admin/handler.py` (`GET /admin/users`, `PUT /admin/teachers/{userId}/approval`, `PUT /admin/users/{userId}/status`, `GET /admin/audit-logs`, `GET /admin/overview`).
- Unit test suite `tests/unit/test_admin.py` (5 passing tests covering admin RBAC, teacher approval/rejection, self-deactivation guard, overview, and audit logs).
- Role-specific sidebar navigation in `frontend/js/views/dashboardShell.js`.
- Administrator dashboard, user/teacher approval management, and audit log views in `frontend/js/views/adminViews.js`.
- Student and Teacher dashboard views in `frontend/js/views/roleDashboards.js`.

## [0.2.0] - Phase 2: Frontend Foundation & Authentication (2026-12-03)

### Added
- Backend shared utilities in `backend/common/` (`config.py`, `responses.py`, `db.py`, `auth_utils.py`, `validators.py`).
- Authentication & profile Lambda handlers in `backend/auth/handler.py` (`GET /users/me`, `PUT /users/profile`, and Cognito `post_confirmation_trigger` with `PENDING_APPROVAL` for teachers and anti-escalation checks).
- Unit test suite `tests/unit/test_auth.py` (7 passing tests via `pytest` + `moto`).
- Framework-free ES6+ frontend foundation (`config.js`, `ui.js`, `auth.js` with in-memory token storage, `api.js` Fetch client, `app.js` hash router).
- Authentication & profile views (`login`, `register`, `verify`, `forgot-password`, `reset-password`, `profile`, and authenticated sidebar shell).

## [0.1.0] - Phase 1: Foundation, Architecture & Documentation (2026-12-03)

### Added
- Created repository directory structure (`frontend/`, `backend/`, `infrastructure/`, `tests/`, `docs/`, `scripts/`).
- Configured Python 3.12 virtual environment and dependencies (`requirements.txt`, `requirements-dev.txt`).
- Configured Tailwind CSS v4 CLI build pipeline (`package.json`, `frontend/css/input.css`, `frontend/index.html`).
- Added `.gitignore` and shared `.env.example` contract.
- Authored all 12 mandatory documentation files in `docs/` covering requirements, three-tier serverless architecture, DynamoDB schema & access patterns, REST API contract, RBAC matrix, security design, testing strategy, deployment guide, team responsibilities, MCA project report, and changelog.

### Not Yet Implemented (Planned for Phases 2–10)
- Frontend authentication pages, role dashboards, and examination runner UI.
- Python AWS Lambda handlers and evaluation engine.
- AWS SAM `template.yaml` and IAM policies.
- Automated unit, integration, and load test suites.
