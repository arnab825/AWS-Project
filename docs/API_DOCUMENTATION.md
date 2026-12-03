# REST API Documentation

> **Implementation Status:** API contract is finalized in Phase 1. Endpoints will be implemented in Python Lambda handlers in Phases 3–8.

## 1. Conventions

- **Base URL:** `{API_BASE_URL}` (API Gateway stage URL)
- **Authentication:** `Authorization: Bearer <Cognito_ID_or_Access_JWT>` required on all endpoints unless noted.
- **Content-Type:** `application/json`
- **Standard Success Envelope:**
  ```json
  {
    "success": true,
    "data": {},
    "message": "Optional status message"
  }
  ```
- **Standard Error Envelope:**
  ```json
  {
    "success": false,
    "error": {
      "code": "FORBIDDEN",
      "message": "Human-readable error description"
    }
  }
  ```
- **HTTP Status Codes:** `200 OK`, `201 Created`, `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `409 Conflict`, `422 Unprocessable Entity`, `500 Internal Server Error`.

---

## 2. Authentication & Profile Endpoints

| Method | Endpoint | Auth | Roles | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/users/me` | JWT | All authenticated | Fetch current user's DynamoDB profile, role, and status |
| `PUT` | `/users/profile` | JWT | All authenticated | Update `fullName` / `department` (cannot modify `role` or `status`) |

---

## 3. Examination Endpoints

| Method | Endpoint | Auth | Roles | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/exams` | JWT | Approved Teacher, Admin | Create a new exam in `DRAFT` status |
| `GET` | `/exams` | JWT | All active users | Students see `PUBLISHED` exams; Teachers see own exams; Admin sees all |
| `GET` | `/exams/{examId}` | JWT | Owner Teacher, Admin, Student (if published) | Get exam details and instructions |
| `PUT` | `/exams/{examId}` | JWT | Owner Teacher, Admin | Update exam settings, schedule, or publish status |
| `DELETE` | `/exams/{examId}` | JWT | Owner Teacher, Admin | Delete eligible exam (draft / zero attempts) |

### Example: `POST /exams` Request
```json
{
  "title": "Cloud Computing Mid-Term",
  "description": "AWS Serverless & Distributed Systems",
  "instructions": "Read each question carefully. Negative marking applies.",
  "duration": 60,
  "totalMarks": 100,
  "passingMarks": 40,
  "negativeMarking": true,
  "randomizeQuestions": true,
  "startTime": "2026-12-10T09:00:00Z",
  "endTime": "2026-12-10T18:00:00Z"
}
```

---

## 4. Question Endpoints

| Method | Endpoint | Auth | Roles | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/exams/{examId}/questions` | JWT | Owner Teacher, Admin | Add an MCQ question to an exam |
| `GET` | `/exams/{examId}/questions` | JWT | Owner Teacher, Admin | List questions with answers & explanations (never exposed to students) |
| `PUT` | `/questions/{questionId}` | JWT | Owner Teacher, Admin | Update a question (requires `examId` in body/query) |
| `DELETE` | `/questions/{questionId}` | JWT | Owner Teacher, Admin | Delete a question (requires `examId` in query) |

---

## 5. Examination Engine (Attempts) Endpoints

| Method | Endpoint | Auth | Roles | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/attempts/start` | JWT | Active Student | Start a new attempt; returns `attemptId`, `expiresAt`, and sanitized questions |
| `GET` | `/attempts/{attemptId}` | JWT | Owner Student, Owner Teacher, Admin | Retrieve attempt state and remaining server time |
| `PUT` | `/attempts/{attemptId}/answers` | JWT | Owner Student | Auto-save answers & `markedForReview` while `IN_PROGRESS` and before `expiresAt` |
| `POST` | `/attempts/{attemptId}/submit` | JWT | Owner Student | Idempotently submit & trigger server-side evaluation |

### Example: `POST /attempts/start` Response (`201 Created`)
```json
{
  "success": true,
  "data": {
    "attemptId": "att-9f8e7d6c-5b4a-3210-fedc-ba9876543210",
    "examId": "exm-11223344-5566-7788-99aa-bbccddeeff00",
    "startedAt": "2026-12-03T14:00:00Z",
    "expiresAt": "2026-12-03T15:00:00Z",
    "status": "IN_PROGRESS",
    "questions": [
      {
        "questionId": "q-1",
        "questionText": "Which AWS service is a serverless NoSQL database?",
        "options": [
          { "id": "opt_a", "text": "Amazon RDS" },
          { "id": "opt_b", "text": "Amazon DynamoDB" }
        ],
        "marks": 2
      }
    ]
  }
}
```
> **Security Rule:** `correctAnswer` and `explanation` are strictly omitted from student attempt payloads.

---

## 6. Results & Reporting Endpoints

| Method | Endpoint | Auth | Roles | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/results` | JWT | Active Student, Admin | Student's own results (Admin can filter all) |
| `GET` | `/results/{resultId}` | JWT | Owner Student, Exam Teacher, Admin | Detailed result breakdown |
| `GET` | `/exams/{examId}/results` | JWT | Owner Teacher, Admin | All student results for a specific exam |
| `GET` | `/results/{resultId}/report` | JWT | Owner Student, Exam Teacher, Admin | Downloadable CSV/PDF result report |

---

## 7. Administration Endpoints

| Method | Endpoint | Auth | Roles | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/admin/users` | JWT | Admin | List users with optional `role` and `status` filters |
| `PUT` | `/admin/teachers/{userId}/approval` | JWT | Admin | Approve (`ACTIVE`) or reject (`REJECTED`) a teacher |
| `PUT` | `/admin/users/{userId}/status` | JWT | Admin | Activate or deactivate an account, or update role |
| `GET` | `/admin/audit-logs` | JWT | Admin | Query platform audit logs |

---

## 8. Analytics Endpoints

| Method | Endpoint | Auth | Roles | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/analytics/teacher` | JWT | Approved Teacher, Admin | Teacher dashboard summary metrics |
| `GET` | `/analytics/exams/{examId}` | JWT | Owner Teacher, Admin | Exam score distribution, average/min/max, pass rate, question correctness |
