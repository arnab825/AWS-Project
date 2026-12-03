# Role Permission Matrix & Ownership Rules

## 1. Role Definitions

- **Administrator (`ADMIN`):** Full platform governance, user & teacher approval management, platform-wide monitoring, and audit review.
- **Teacher / Faculty (`TEACHER`):** Can create and manage *their own* examinations, questions, submissions, and analytics **only when account status is `ACTIVE`** (approved by an Administrator).
- **Student (`STUDENT`):** Can view published examinations, start/submit *their own* attempts, and view/download *their own* results when account status is `ACTIVE`.

---

## 2. Permission Matrix

| Capability / Resource | Admin | Teacher (Approved) | Teacher (Pending) | Student |
| :--- | :---: | :---: | :---: | :---: |
| View/Update Own Profile | Yes | Yes | Yes | Yes |
| Approve / Reject Teachers | Yes | No | No | No |
| Activate / Deactivate Users | Yes | No | No | No |
| View Audit Logs | Yes | No | No | No |
| Create Examination | Yes | Yes | No | No |
| Edit / Delete Own Examination | Yes | Yes | No | No |
| Edit / Delete Another Teacher's Exam | Yes | No | No | No |
| Manage Questions on Own Exam | Yes | Yes | No | No |
| View `correctAnswer` Before Exam Ends | Yes | Yes (Own) | No | **Never** |
| Start / Answer / Submit Exam Attempt | No | No | No | Yes (Own) |
| View Own Results & Download Report | Yes | No | No | Yes |
| View Exam Results & Analytics | Yes | Yes (Own Exam) | No | No |
| Download Another Student's Result | Yes | Yes (Own Exam) | No | **Never** |

---

## 3. Resource Ownership Enforcement Rules

1. **Identity Source:** `userId` is extracted strictly from API Gateway's verified Cognito JWT `sub` claim (`requestContext.authorizer.claims.sub`), never from request body or query parameters.
2. **Role & Status Verification:** Every protected Lambda queries the `Users` table by `userId` to verify both `role` and `status == "ACTIVE"`.
3. **Exam Ownership:** `PUT/DELETE /exams/{examId}` and question mutations verify `exam.teacherId == caller.userId` unless `caller.role == "ADMIN"`.
4. **Attempt Ownership:** `GET/PUT/POST /attempts/{attemptId}*` verifies `attempt.studentId == caller.userId` for students.
5. **Result Privacy:** `GET /results/{resultId}*` verifies `result.studentId == caller.userId` (for students) or `exam.teacherId == caller.userId` (for teachers) or `caller.role == "ADMIN"`.
