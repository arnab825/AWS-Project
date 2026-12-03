# Least-Privilege IAM Policy Design

Each AWS Lambda function in [template.yaml](../template.yaml) is scoped to only the DynamoDB tables and AWS actions required for its responsibility:

| Lambda Function | DynamoDB Read | DynamoDB Write/CRUD | Other AWS Permissions |
| :--- | :--- | :--- | :--- |
| `PostConfirmationFunction` | — | `UsersTable` (Write), `AuditLogsTable` (Write) | `cognito-idp:AdminAddUserToGroup` on User Pool |
| `AuthFunction` | — | `UsersTable` (CRUD), `AuditLogsTable` (Write) | CloudWatch Logs |
| `AdminFunction` | `ExamsTable` | `UsersTable` (CRUD), `AuditLogsTable` (CRUD) | CloudWatch Logs |
| `ExamsFunction` | `UsersTable`, `AttemptsTable` | `ExamsTable` (CRUD), `QuestionsTable` (CRUD), `AuditLogsTable` (Write) | CloudWatch Logs |
| `QuestionsFunction` | `UsersTable`, `ExamsTable` | `QuestionsTable` (CRUD), `AuditLogsTable` (Write) | CloudWatch Logs |
| `AttemptsFunction` | `UsersTable`, `ExamsTable`, `QuestionsTable` | `AttemptsTable` (CRUD), `ResultsTable` (CRUD), `AuditLogsTable` (Write) | `ses:SendEmail`, `ses:SendRawEmail` |
| `ResultsFunction` | `UsersTable`, `ExamsTable`, `ResultsTable` | — | CloudWatch Logs |
| `AnalyticsFunction` | `UsersTable`, `ExamsTable`, `QuestionsTable`, `ResultsTable` | — | CloudWatch Logs |

No function is granted `dynamodb:*` or `AdministratorAccess`.
