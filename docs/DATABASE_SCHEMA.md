# Database Schema & Access Patterns (Amazon DynamoDB)

> **Implementation Status:** Schema and access patterns are finalized and provisioned in `infrastructure/template.yaml` (and verified via `moto` in `tests/`).

## 0. Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    USERS ||--o{ EXAMS : "creates (teacherId)"
    USERS ||--o{ ATTEMPTS : "starts (studentId)"
    USERS ||--o{ RESULTS : "earns (studentId)"
    USERS ||--o{ AUDIT_LOGS : "performs (actorId)"
    EXAMS ||--|{ QUESTIONS : "contains (examId)"
    EXAMS ||--o{ ATTEMPTS : "has (examId)"
    EXAMS ||--o{ RESULTS : "summarizes (examId)"
    ATTEMPTS ||--o| RESULTS : "evaluates to (attemptId)"
```

## 1. Access Patterns Analysis

Before finalizing table keys and Global Secondary Indexes (GSIs), every query required by the application modules was mapped:

| ID | Access Pattern | Entity | Key / Index Used |
| :--- | :--- | :--- | :--- |
| **AP-01** | Get user profile & role/status by `userId` | Users | Base Table PK (`userId`) |
| **AP-02** | List users by role (e.g., pending teachers) sorted by `createdAt` | Users | GSI `RoleStatusIndex` (`role`, `createdAt`) |
| **AP-03** | Lookup user by email | Users | GSI `EmailIndex` (`email`) |
| **AP-04** | Get exam metadata by `examId` | Exams | Base Table PK (`examId`) |
| **AP-05** | List exams created by a specific teacher | Exams | GSI `TeacherExamsIndex` (`teacherId`, `createdAt`) |
| **AP-06** | List published exams for students ordered by `startTime` | Exams | GSI `StatusScheduleIndex` (`status`, `startTime`) |
| **AP-07** | List all questions belonging to an exam | Questions | Base Table PK (`examId`) |
| **AP-08** | Get/update/delete a specific question in an exam | Questions | Base Table PK (`examId`), SK (`questionId`) |
| **AP-09** | Get an attempt by `attemptId` (supports multiple attempts per student) | Attempts | Base Table PK (`attemptId`) |
| **AP-10** | List all attempts by a student (dashboard & history) | Attempts | GSI `StudentAttemptsIndex` (`studentId`, `startedAt`) |
| **AP-11** | List all attempts for an exam (teacher monitoring) | Attempts | GSI `ExamAttemptsIndex` (`examId`, `startedAt`) |
| **AP-12** | Get result by `resultId` | Results | Base Table PK (`resultId`) |
| **AP-13** | Check/get result by `attemptId` (idempotency & lookup) | Results | GSI `AttemptResultIndex` (`attemptId`) |
| **AP-14** | List results for a student ordered by `evaluatedAt` | Results | GSI `StudentResultsIndex` (`studentId`, `evaluatedAt`) |
| **AP-15** | List all results for an exam ordered by `obtainedMarks` | Results | GSI `ExamResultsIndex` (`examId`, `obtainedMarks`) |
| **AP-16** | List audit logs chronologically by category | AuditLogs | Base Table PK (`entityType`), SK (`timestampLogId`) |

---

## 2. Table Definitions

### 2.1 `Users` Table
- **Partition Key (PK):** `userId` (String — Cognito `sub`)
- **Attributes:** `userId`, `fullName`, `email`, `role` (`ADMIN` | `TEACHER` | `STUDENT`), `status` (`ACTIVE` | `PENDING_APPROVAL` | `REJECTED` | `DEACTIVATED`), `department`, `createdAt`, `updatedAt`
- **GSIs:**
  - `RoleStatusIndex`: PK `role` (S), SK `createdAt` (S)
  - `EmailIndex`: PK `email` (S)

### 2.2 `Exams` Table
- **Partition Key (PK):** `examId` (String — UUIDv4)
- **Attributes:** `examId`, `teacherId`, `title`, `description`, `instructions`, `duration` (Number, minutes), `totalMarks` (Number), `passingMarks` (Number), `negativeMarking` (Boolean), `randomizeQuestions` (Boolean), `questionSelectionCount` (Number, optional), `startTime` (ISO-8601 String), `endTime` (ISO-8601 String), `status` (`DRAFT` | `PUBLISHED` | `CLOSED`), `createdAt`, `updatedAt`
- **GSIs:**
  - `TeacherExamsIndex`: PK `teacherId` (S), SK `createdAt` (S)
  - `StatusScheduleIndex`: PK `status` (S), SK `startTime` (S)

### 2.3 `Questions` Table
- **Partition Key (PK):** `examId` (String)
- **Sort Key (SK):** `questionId` (String — UUIDv4)
- **Attributes:** `examId`, `questionId`, `questionText`, `options` (List of `{id, text}`), `correctAnswer` (String — option ID, **never returned to students during attempts**), `marks` (Number), `negativeMarks` (Number), `explanation` (String), `difficulty` (`EASY` | `MEDIUM` | `HARD`), `createdAt`, `updatedAt`

### 2.4 `Attempts` Table
> **Design Note:** `attemptId` is the sole Partition Key so a student can have multiple attempts for the same exam without key collisions.
- **Partition Key (PK):** `attemptId` (String — UUIDv4)
- **Attributes:** `attemptId`, `examId`, `studentId`, `questionOrder` (List of `questionId` strings), `answers` (Map `{questionId: selectedOptionId}`), `markedForReview` (List of `questionId` strings), `startedAt` (ISO-8601), `expiresAt` (ISO-8601), `submittedAt` (ISO-8601 | null), `status` (`IN_PROGRESS` | `SUBMITTED` | `EVALUATED` | `EXPIRED`)
- **GSIs:**
  - `StudentAttemptsIndex`: PK `studentId` (S), SK `startedAt` (S)
  - `ExamAttemptsIndex`: PK `examId` (S), SK `startedAt` (S)

### 2.5 `Results` Table
- **Partition Key (PK):** `resultId` (String — UUIDv4)
- **Attributes:** `resultId`, `attemptId`, `examId`, `studentId`, `obtainedMarks` (Number), `totalMarks` (Number), `percentage` (Number), `correctCount` (Number), `incorrectCount` (Number), `unansweredCount` (Number), `resultStatus` (`PASS` | `FAIL`), `questionBreakdown` (List), `evaluatedAt` (ISO-8601)
- **GSIs:**
  - `AttemptResultIndex`: PK `attemptId` (S)
  - `StudentResultsIndex`: PK `studentId` (S), SK `evaluatedAt` (S)
  - `ExamResultsIndex`: PK `examId` (S), SK `obtainedMarks` (N)

### 2.6 `AuditLogs` Table
- **Partition Key (PK):** `entityType` (String — e.g., `USER`, `EXAM`, `ATTEMPT`, `ADMIN`)
- **Sort Key (SK):** `timestampLogId` (String — `<ISO-8601>#<UUID>`)
- **Attributes:** `entityType`, `timestampLogId`, `actorId`, `actorRole`, `action`, `targetId`, `details` (Map), `ipAddress`, `createdAt`

---

## 3. Sample Records

### User Record
```json
{
  "userId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "fullName": "Aarav Sharma",
  "email": "aarav.sharma@university.edu",
  "role": "TEACHER",
  "status": "PENDING_APPROVAL",
  "createdAt": "2026-12-03T10:00:00Z",
  "updatedAt": "2026-12-03T10:00:00Z"
}
```

### Attempt Record
```json
{
  "attemptId": "att-9f8e7d6c-5b4a-3210-fedc-ba9876543210",
  "examId": "exm-11223344-5566-7788-99aa-bbccddeeff00",
  "studentId": "stu-00112233-4455-6677-8899-aabbccddeeff",
  "questionOrder": ["q-1", "q-3", "q-2"],
  "answers": {
    "q-1": "opt_b",
    "q-3": "opt_a"
  },
  "markedForReview": ["q-3"],
  "startedAt": "2026-12-03T14:00:00Z",
  "expiresAt": "2026-12-03T15:00:00Z",
  "submittedAt": null,
  "status": "IN_PROGRESS"
}
```
