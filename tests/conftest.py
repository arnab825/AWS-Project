"""Shared pytest fixtures for DynamoDB mocking."""

import os
import sys
from pathlib import Path

import boto3
from moto import mock_aws
import pytest

# Ensure project root is on sys.path for imports
ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

os.environ.setdefault("AWS_DEFAULT_REGION", "ap-south-1")
os.environ.setdefault("AWS_REGION", "ap-south-1")
os.environ.setdefault("ENVIRONMENT", "test")
os.environ.setdefault("USERS_TABLE", "ExamSystem-Users-test")
os.environ.setdefault("EXAMS_TABLE", "ExamSystem-Exams-test")
os.environ.setdefault("QUESTIONS_TABLE", "ExamSystem-Questions-test")
os.environ.setdefault("ATTEMPTS_TABLE", "ExamSystem-Attempts-test")
os.environ.setdefault("RESULTS_TABLE", "ExamSystem-Results-test")
os.environ.setdefault("AUDIT_LOGS_TABLE", "ExamSystem-AuditLogs-test")


@pytest.fixture
def aws_tables():
    with mock_aws():
        ddb = boto3.resource("dynamodb", region_name="ap-south-1")
        ddb.create_table(
            TableName="ExamSystem-Users-test",
            KeySchema=[{"AttributeName": "userId", "KeyType": "HASH"}],
            AttributeDefinitions=[
                {"AttributeName": "userId", "AttributeType": "S"},
                {"AttributeName": "role", "AttributeType": "S"},
                {"AttributeName": "createdAt", "AttributeType": "S"},
                {"AttributeName": "email", "AttributeType": "S"},
            ],
            GlobalSecondaryIndexes=[
                {
                    "IndexName": "RoleStatusIndex",
                    "KeySchema": [
                        {"AttributeName": "role", "KeyType": "HASH"},
                        {"AttributeName": "createdAt", "KeyType": "RANGE"},
                    ],
                    "Projection": {"ProjectionType": "ALL"},
                },
                {
                    "IndexName": "EmailIndex",
                    "KeySchema": [{"AttributeName": "email", "KeyType": "HASH"}],
                    "Projection": {"ProjectionType": "ALL"},
                },
            ],
            BillingMode="PAY_PER_REQUEST",
        )
        ddb.create_table(
            TableName="ExamSystem-Exams-test",
            KeySchema=[{"AttributeName": "examId", "KeyType": "HASH"}],
            AttributeDefinitions=[
                {"AttributeName": "examId", "AttributeType": "S"},
                {"AttributeName": "teacherId", "AttributeType": "S"},
                {"AttributeName": "createdAt", "AttributeType": "S"},
                {"AttributeName": "status", "AttributeType": "S"},
                {"AttributeName": "startTime", "AttributeType": "S"},
            ],
            GlobalSecondaryIndexes=[
                {
                    "IndexName": "TeacherExamsIndex",
                    "KeySchema": [
                        {"AttributeName": "teacherId", "KeyType": "HASH"},
                        {"AttributeName": "createdAt", "KeyType": "RANGE"},
                    ],
                    "Projection": {"ProjectionType": "ALL"},
                },
                {
                    "IndexName": "StatusScheduleIndex",
                    "KeySchema": [
                        {"AttributeName": "status", "KeyType": "HASH"},
                        {"AttributeName": "startTime", "KeyType": "RANGE"},
                    ],
                    "Projection": {"ProjectionType": "ALL"},
                },
            ],
            BillingMode="PAY_PER_REQUEST",
        )
        ddb.create_table(
            TableName="ExamSystem-Questions-test",
            KeySchema=[
                {"AttributeName": "examId", "KeyType": "HASH"},
                {"AttributeName": "questionId", "KeyType": "RANGE"},
            ],
            AttributeDefinitions=[
                {"AttributeName": "examId", "AttributeType": "S"},
                {"AttributeName": "questionId", "AttributeType": "S"},
            ],
            BillingMode="PAY_PER_REQUEST",
        )
        ddb.create_table(
            TableName="ExamSystem-Attempts-test",
            KeySchema=[{"AttributeName": "attemptId", "KeyType": "HASH"}],
            AttributeDefinitions=[
                {"AttributeName": "attemptId", "AttributeType": "S"},
                {"AttributeName": "studentId", "AttributeType": "S"},
                {"AttributeName": "examId", "AttributeType": "S"},
                {"AttributeName": "startedAt", "AttributeType": "S"},
            ],
            GlobalSecondaryIndexes=[
                {
                    "IndexName": "StudentAttemptsIndex",
                    "KeySchema": [
                        {"AttributeName": "studentId", "KeyType": "HASH"},
                        {"AttributeName": "startedAt", "KeyType": "RANGE"},
                    ],
                    "Projection": {"ProjectionType": "ALL"},
                },
                {
                    "IndexName": "ExamAttemptsIndex",
                    "KeySchema": [
                        {"AttributeName": "examId", "KeyType": "HASH"},
                        {"AttributeName": "startedAt", "KeyType": "RANGE"},
                    ],
                    "Projection": {"ProjectionType": "ALL"},
                },
            ],
            BillingMode="PAY_PER_REQUEST",
        )
        ddb.create_table(
            TableName="ExamSystem-Results-test",
            KeySchema=[{"AttributeName": "resultId", "KeyType": "HASH"}],
            AttributeDefinitions=[
                {"AttributeName": "resultId", "AttributeType": "S"},
                {"AttributeName": "attemptId", "AttributeType": "S"},
                {"AttributeName": "studentId", "AttributeType": "S"},
                {"AttributeName": "evaluatedAt", "AttributeType": "S"},
                {"AttributeName": "examId", "AttributeType": "S"},
                {"AttributeName": "obtainedMarks", "AttributeType": "N"},
            ],
            GlobalSecondaryIndexes=[
                {
                    "IndexName": "AttemptResultIndex",
                    "KeySchema": [{"AttributeName": "attemptId", "KeyType": "HASH"}],
                    "Projection": {"ProjectionType": "ALL"},
                },
                {
                    "IndexName": "StudentResultsIndex",
                    "KeySchema": [
                        {"AttributeName": "studentId", "KeyType": "HASH"},
                        {"AttributeName": "evaluatedAt", "KeyType": "RANGE"},
                    ],
                    "Projection": {"ProjectionType": "ALL"},
                },
                {
                    "IndexName": "ExamResultsIndex",
                    "KeySchema": [
                        {"AttributeName": "examId", "KeyType": "HASH"},
                        {"AttributeName": "obtainedMarks", "KeyType": "RANGE"},
                    ],
                    "Projection": {"ProjectionType": "ALL"},
                },
            ],
            BillingMode="PAY_PER_REQUEST",
        )
        ddb.create_table(
            TableName="ExamSystem-AuditLogs-test",
            KeySchema=[
                {"AttributeName": "entityType", "KeyType": "HASH"},
                {"AttributeName": "timestampLogId", "KeyType": "RANGE"},
            ],
            AttributeDefinitions=[
                {"AttributeName": "entityType", "AttributeType": "S"},
                {"AttributeName": "timestampLogId", "AttributeType": "S"},
            ],
            BillingMode="PAY_PER_REQUEST",
        )
        yield ddb
