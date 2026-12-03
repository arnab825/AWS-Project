# Security Architecture

> **Implementation Status:** Security controls are designed in Phase 1 and will be enforced across frontend, Lambda handlers, and IAM templates in Phases 2–9.

## 1. Authentication & Session Security
- **Amazon Cognito User Pools:** Handles password hashing, SRP/hosted auth flows, password complexity, and forgot-password verification codes.
- **No `localStorage` Tokens:** Authentication tokens must NOT be stored in `localStorage`. Tokens are held in memory (or `sessionStorage` / secure cookie pattern where appropriate; never `localStorage`) and cleared on logout.
- **HTTPS-Only:** CloudFront and API Gateway enforce TLS 1.2+ for all traffic.

## 2. Authorization & Backend Verification
- **API Gateway Cognito Authorizer:** Validates JWT signature, issuer, audience, and expiration before invoking Lambda.
- **Zero-Trust Client Inputs:** Client-submitted `role`, `teacherId`, `studentId`, `marks`, or `submittedAt` values are ignored or rejected.
- **Teacher Approval Gate:** Newly registered teachers are assigned `PENDING_APPROVAL` and blocked from `/exams`, `/questions`, and `/analytics` until an Admin sets `ACTIVE`.

## 3. Examination & Submission Integrity
- **Answer Key Protection:** `correctAnswer` and `explanation` are stripped from all student-facing endpoints (`GET /exams/{id}`, `POST /attempts/start`, `GET /attempts/{id}`).
- **Server-Authoritative Timing:** `startedAt` and `expiresAt` are computed in UTC on the server (`startedAt + duration`).
- **Conditional Writes & Idempotency:**
  - Saving answers requires `attribute_exists(attemptId) AND studentId = :uid AND #status = :in_progress AND expiresAt >= :now`.
  - Submitting requires conditional transition `IN_PROGRESS -> SUBMITTED` so concurrent double-clicks cannot trigger duplicate evaluation.
  - Result creation checks/uses `AttemptResultIndex` and conditional `attribute_not_exists(resultId)` so each attempt produces at most one result.

## 4. Data Protection & IAM
- **Least-Privilege IAM:** Each Lambda function receives only the DynamoDB table/index ARNs and SES actions it requires (no `dynamodb:*` or `*` resource wildcards).
- **No Hardcoded Credentials:** AWS SDK (`boto3`) uses IAM execution roles in AWS and environment-injected credentials locally.
- **XSS Prevention:** Frontend renders user-supplied text via `textContent` / safe DOM APIs rather than unsanitized `innerHTML`.

## 5. Audit Logging
- Sensitive actions (teacher approval/rejection, user activation/deactivation, exam publish/delete, attempt submission) are written to `AuditLogs` and structured CloudWatch Logs.
