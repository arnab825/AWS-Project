"""Environment configuration for AWS Lambda handlers."""

import os


def get_env(name: str, default: str = "") -> str:
    return os.environ.get(name, default)


AWS_REGION = get_env("AWS_REGION", "ap-south-1")
ENVIRONMENT = get_env("ENVIRONMENT", "dev")

USERS_TABLE = get_env("USERS_TABLE", f"ExamSystem-Users-{ENVIRONMENT}")
EXAMS_TABLE = get_env("EXAMS_TABLE", f"ExamSystem-Exams-{ENVIRONMENT}")
QUESTIONS_TABLE = get_env("QUESTIONS_TABLE", f"ExamSystem-Questions-{ENVIRONMENT}")
ATTEMPTS_TABLE = get_env("ATTEMPTS_TABLE", f"ExamSystem-Attempts-{ENVIRONMENT}")
RESULTS_TABLE = get_env("RESULTS_TABLE", f"ExamSystem-Results-{ENVIRONMENT}")
AUDIT_LOGS_TABLE = get_env("AUDIT_LOGS_TABLE", f"ExamSystem-AuditLogs-{ENVIRONMENT}")
NOTICES_TABLE = get_env("NOTICES_TABLE", f"ExamSystem-Notices-{ENVIRONMENT}")
AVATARS_BUCKET = get_env("AVATARS_BUCKET", "")

COGNITO_USER_POOL_ID = get_env("COGNITO_USER_POOL_ID", "")
SES_SENDER_EMAIL = get_env("SES_SENDER_EMAIL", "")
FRONTEND_ORIGIN = get_env("FRONTEND_ORIGIN", "*")
