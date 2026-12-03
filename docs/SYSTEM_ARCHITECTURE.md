# System Architecture

> **Implementation Status:** All three architectural tiers, Python Lambda handlers, frontend modules, and `infrastructure/template.yaml` are implemented and verified locally.

## 1. Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | HTML5, Tailwind CSS v4 (`@tailwindcss/cli`), Vanilla JavaScript (ES6+ modules), Fetch API, Lucide Icons |
| **Backend** | Python 3.12, AWS Lambda, Boto3, JSON REST APIs |
| **Database** | Amazon DynamoDB (6 tables with GSIs, conditional writes) |
| **Authentication** | Amazon Cognito User Pool & Groups (`Admin`, `Teacher`, `Student`), API Gateway Cognito Authorizer |
| **Hosting & CDN** | Amazon S3 (private bucket), Amazon CloudFront (HTTPS via OAC) |
| **Notifications & Ops** | Amazon SES, Amazon CloudWatch Logs & Alarms, AWS IAM, AWS SAM |
| **Testing** | `pytest`, `moto` (DynamoDB mocking), `ThreadPoolExecutor` load benchmark |

---

## 2. Three-Tier Serverless Architecture

The platform follows a strict **three-tier serverless architecture** on AWS:

1. **Presentation Tier (Frontend)**
   - **Technologies:** HTML5, Tailwind CSS v4 (compiled static CSS), Vanilla JavaScript (ES6+), Fetch API, Lucide Icons.
   - **AWS Hosting:** Amazon S3 (private bucket) fronted by Amazon CloudFront (HTTPS-only, Origin Access Control).
   - **Security:** No framework dependencies, no AWS SDK credentials in browser code, and no auth tokens stored in `localStorage`.

2. **Application & Logic Tier (Backend)**
   - **Technologies:** Python 3.12, Boto3, JSON REST APIs.
   - **AWS Compute & Routing:** Amazon API Gateway (REST API with Amazon Cognito Authorizer) invoking AWS Lambda functions.
   - **Authorization:** API Gateway validates the Cognito JWT signature and expiry; each Lambda function additionally verifies the caller's role, approval status (`ACTIVE` vs `PENDING_APPROVAL`), and resource ownership against DynamoDB.

3. **Data, Identity, Notification & Observability Tier**
   - **Database:** Amazon DynamoDB (on-demand capacity, conditional writes, GSIs).
   - **Identity:** Amazon Cognito User Pool with `Admin`, `Teacher`, and `Student` groups.
   - **Notifications:** Amazon SES for result summary emails.
   - **Monitoring:** Amazon CloudWatch Logs and Metrics.

---

## 2. AWS Service Responsibilities

| Service | Responsibility |
| :--- | :--- |
| **Amazon S3** | Stores static HTML, compiled CSS, JS modules, and assets. |
| **Amazon CloudFront** | Global CDN, TLS/HTTPS termination, caching, and SPA/page routing. |
| **Amazon Cognito** | User registration, login, password reset, MFA-ready JWT issuance, and role groups. |
| **Amazon API Gateway** | REST endpoint routing, request throttling, CORS, and JWT validation via Cognito Authorizer. |
| **AWS Lambda** | Stateless Python handlers for auth hooks, exams, questions, exam engine, results, analytics, and admin. |
| **Amazon DynamoDB** | Low-latency NoSQL persistence with conditional writes for idempotent attempt submission. |
| **Amazon SES** | Transactional result notification emails to students upon evaluation. |
| **Amazon CloudWatch** | Centralized structured Lambda logs, error alarms, and API latency metrics. |
| **AWS IAM** | Least-privilege execution roles scoped per Lambda function. |
| **AWS SAM** | Infrastructure as Code (`template.yaml`) for reproducible deployments. |

---

## 3. Architecture Diagram

```mermaid
flowchart TD
    User["Student / Teacher / Admin Browser"] -->|HTTPS| CF["Amazon CloudFront"]
    CF -->|Static Assets| S3["Amazon S3 Bucket"]
    User -->|Auth: SignUp / SignIn / Reset| Cognito["Amazon Cognito User Pool"]
    User -->|REST API + JWT| APIGW["Amazon API Gateway"]
    APIGW -->|Validate JWT| Cognito
    APIGW -->|Invoke| LambdaAuth["Lambda: Auth & Profile"]
    APIGW -->|Invoke| LambdaExam["Lambda: Exams & Questions"]
    APIGW -->|Invoke| LambdaEngine["Lambda: Attempt & Evaluation Engine"]
    APIGW -->|Invoke| LambdaAdmin["Lambda: Admin & Analytics"]
    LambdaAuth --> DDB[("Amazon DynamoDB")]
    LambdaExam --> DDB
    LambdaEngine --> DDB
    LambdaAdmin --> DDB
    LambdaEngine -->|Result Email| SES["Amazon SES"]
    LambdaAuth --> CW["Amazon CloudWatch"]
    LambdaExam --> CW
    LambdaEngine --> CW
    LambdaAdmin --> CW
```

---

## 4. Examination Request Flow

```mermaid
sequenceDiagram
    participant S as Student Browser
    participant AG as API Gateway + Cognito Auth
    participant L as Attempts Lambda
    participant DB as DynamoDB

    S->>AG: POST /attempts/start (examId)
    AG->>L: Verified JWT (sub, groups)
    L->>DB: Verify exam published & within schedule
    L->>DB: Put Attempt (attemptId, startedAt, expiresAt, IN_PROGRESS)
    L->>DB: Query Questions (strip correctAnswer & explanation)
    L-->>S: 201 Created (attemptId, expiresAt, questions[])

    loop Auto-save & Navigation
        S->>AG: PUT /attempts/{attemptId}/answers
        AG->>L: Verified JWT
        L->>DB: Conditional Update (owner == sub AND status == IN_PROGRESS AND now <= expiresAt)
        L-->>S: 200 OK
    end

    S->>AG: POST /attempts/{attemptId}/submit
    AG->>L: Verified JWT
    L->>DB: Conditional Update status IN_PROGRESS -> SUBMITTED
    L->>DB: Fetch Questions (with correctAnswer) & Evaluate
    L->>DB: Transactional/Conditional Put Result & Mark Attempt EVALUATED
    L-->>S: 200 OK (resultSummary)
```

---

## 6. UML Class Diagram

```mermaid
classDiagram
    class User {
        +String userId
        +String fullName
        +String email
        +String role
        +String status
        +String department
    }
    class Exam {
        +String examId
        +String teacherId
        +String title
        +Number duration
        +Number totalMarks
        +Number passingMarks
        +Boolean negativeMarking
        +Boolean randomizeQuestions
        +String status
    }
    class Question {
        +String examId
        +String questionId
        +String questionText
        +List options
        +String correctAnswer
        +Number marks
        +Number negativeMarks
        +String difficulty
    }
    class Attempt {
        +String attemptId
        +String examId
        +String studentId
        +List questionOrder
        +Map answers
        +String startedAt
        +String expiresAt
        +String status
    }
    class Result {
        +String resultId
        +String attemptId
        +String examId
        +String studentId
        +Number obtainedMarks
        +Number totalMarks
        +Number percentage
        +String resultStatus
    }
    class AuditLog {
        +String entityType
        +String timestampLogId
        +String actorId
        +String action
        +String targetId
    }

    User "1" --> "0..*" Exam : creates (Teacher)
    Exam "1" *-- "1..*" Question : contains
    User "1" --> "0..*" Attempt : takes (Student)
    Exam "1" --> "0..*" Attempt : has
    Attempt "1" --> "0..1" Result : produces
    User "1" --> "0..*" AuditLog : triggers
```

---

## 7. UML State Diagrams

### Attempt Lifecycle
```mermaid
stateDiagram-v2
    [*] --> IN_PROGRESS : POST /attempts/start
    IN_PROGRESS --> IN_PROGRESS : PUT /attempts/{id}/answers
    IN_PROGRESS --> SUBMITTED : POST /attempts/{id}/submit (before expiresAt)
    IN_PROGRESS --> EXPIRED : Server deadline passed (expiresAt < now)
    SUBMITTED --> EVALUATED : Server evaluation + Result persisted
    EVALUATED --> [*]
```

### Teacher Account Approval Lifecycle
```mermaid
stateDiagram-v2
    [*] --> PENDING_APPROVAL : Cognito PostConfirmation (TEACHER)
    PENDING_APPROVAL --> ACTIVE : Admin Approves
    PENDING_APPROVAL --> REJECTED : Admin Rejects
    ACTIVE --> DEACTIVATED : Admin Deactivates
    DEACTIVATED --> ACTIVE : Admin Reactivates
```

---

## 8. Deadline Enforcement Note

- **Submission-Time Enforcement:** Every answer-save and submit request checks `current_utc_time <= attempt.expiresAt` (with a small configurable grace window only if explicitly configured, default `0s` server-authoritative). Attempts submitted after `expiresAt` are rejected or finalized as expired according to server rules, and client timers never override server timestamps.
- **Background Finalization:** EventBridge Scheduler for unattended/abandoned attempt finalization is an optional enhancement; unless deployed in Phase 7, expiry enforcement is performed authoritatively at answer-save, resume, and submission time.
