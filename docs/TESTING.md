# Testing Strategy & Measured Results

> **Implementation Status:** Automated unit, integration, concurrency, failure-recovery, and local 75-user load tests are implemented and passing.

## 1. Test Pyramid & Tools

- **Unit Tests (`tests/unit/`):** `pytest` + `moto` (mocked DynamoDB) covering authentication, RBAC, admin governance, exam/question lifecycle, examination engine, evaluation, and analytics.
- **Integration & Concurrency Tests (`tests/integration/`):** `pytest` + `moto` covering 10-thread concurrent duplicate submissions, simulated DynamoDB `ClientError` failure & recovery, malformed JSON, and missing auth.
- **Load Test (`tests/load/load_test.py`):** Python `ThreadPoolExecutor` benchmark simulating 75 concurrent users (`start` -> `save` -> `submit`).

## 2. Implemented Test Suites

| Suite | File | Scope |
| :--- | :--- | :--- |
| Auth & RBAC | `tests/unit/test_auth.py` | Cognito PostConfirmation, profile update, role escalation block, teacher approval gate |
| Admin Governance | `tests/unit/test_admin.py` | User filtering, teacher approval/rejection, self-deactivation guard, overview, audit logs |
| Exams & Questions | `tests/unit/test_exams_questions.py` | Pending teacher block, publish-requires-question, cross-teacher ownership, attempt-safe delete |
| Exam Engine & Results | `tests/unit/test_exam_engine.py` | Answer-key sanitization, ownership, option validation, timer expiry, negative marking, idempotency, CSV privacy |
| Analytics | `tests/unit/test_analytics.py` | Teacher summary, exam score distribution, pass rate, question accuracy |
| Concurrency & Recovery | `tests/integration/test_security_concurrency.py` | 10-thread concurrent submit -> 1 result, simulated DynamoDB outage & recovery, malformed JSON |

## 3. Load Testing Results (75 Simulated Users)

Executed via `python tests/load/load_test.py --users 75` (25 concurrent worker threads, 3 requests per user: `start`, `save`, `submit`):

| Metric | Measured Value (Local `moto` + In-Process Handlers) |
| :--- | :--- |
| Simulated Concurrent Users | 75 |
| Total Requests | 225 |
| Errors | 0 |
| Wall Time | 6.75 s |
| Throughput | 33.36 req/s |
| p50 Latency | 539.43 ms |
| p95 Latency | 1412.86 ms |
| p99 Latency | 2400.99 ms |
| Max Latency | 2629.54 ms |

### Documented Limitations
- The benchmark above ran in-process against `moto` in-memory DynamoDB on a single local machine; it measures Python handler + DynamoDB marshalling overhead rather than live AWS API Gateway network latency, Lambda cold starts, or DynamoDB network RTT.
- Live AWS load testing requires deploying `infrastructure/template.yaml` to an AWS account.
