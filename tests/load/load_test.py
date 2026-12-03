"""Load test for 50-100 simulated concurrent examination users."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import sys
import time

import boto3
from moto import mock_aws

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = min(len(sorted_vals) - 1, int(round((pct / 100.0) * (len(sorted_vals) - 1))))
    return round(sorted_vals[idx], 2)


def run_local_load_test(num_users: int = 75) -> dict:
    """Simulate `num_users` concurrent students starting, saving, and submitting an exam."""
    os.environ["AWS_DEFAULT_REGION"] = "ap-south-1"
    os.environ["AWS_REGION"] = "ap-south-1"
    os.environ["ENVIRONMENT"] = "load"
    os.environ["USERS_TABLE"] = "ExamSystem-Users-load"
    os.environ["EXAMS_TABLE"] = "ExamSystem-Exams-load"
    os.environ["QUESTIONS_TABLE"] = "ExamSystem-Questions-load"
    os.environ["ATTEMPTS_TABLE"] = "ExamSystem-Attempts-load"
    os.environ["RESULTS_TABLE"] = "ExamSystem-Results-load"
    os.environ["AUDIT_LOGS_TABLE"] = "ExamSystem-AuditLogs-load"
    os.environ["SES_SENDER_EMAIL"] = ""

    from backend.attempts.handler import lambda_handler as attempts_handler
    from backend.exams.handler import lambda_handler as exams_handler
    from backend.questions.handler import lambda_handler as questions_handler

    with mock_aws():
        ddb = boto3.resource("dynamodb", region_name="ap-south-1")
        ddb.create_table(
            TableName="ExamSystem-Users-load",
            KeySchema=[{"AttributeName": "userId", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "userId", "AttributeType": "S"}],
            BillingMode="PAY_PER_REQUEST",
        )
        ddb.create_table(
            TableName="ExamSystem-Exams-load",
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
            TableName="ExamSystem-Questions-load",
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
            TableName="ExamSystem-Attempts-load",
            KeySchema=[{"AttributeName": "attemptId", "KeyType": "HASH"}],
            AttributeDefinitions=[
                {"AttributeName": "attemptId", "AttributeType": "S"},
                {"AttributeName": "examId", "AttributeType": "S"},
                {"AttributeName": "startedAt", "AttributeType": "S"},
            ],
            GlobalSecondaryIndexes=[
                {
                    "IndexName": "ExamAttemptsIndex",
                    "KeySchema": [
                        {"AttributeName": "examId", "KeyType": "HASH"},
                        {"AttributeName": "startedAt", "KeyType": "RANGE"},
                    ],
                    "Projection": {"ProjectionType": "ALL"},
                }
            ],
            BillingMode="PAY_PER_REQUEST",
        )
        ddb.create_table(
            TableName="ExamSystem-Results-load",
            KeySchema=[{"AttributeName": "resultId", "KeyType": "HASH"}],
            AttributeDefinitions=[
                {"AttributeName": "resultId", "AttributeType": "S"},
                {"AttributeName": "attemptId", "AttributeType": "S"},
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
            TableName="ExamSystem-AuditLogs-load",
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

        users_table = ddb.Table("ExamSystem-Users-load")
        users_table.put_item(
            Item={
                "userId": "tch-load",
                "fullName": "Load Teacher",
                "email": "tch@load.test",
                "role": "TEACHER",
                "status": "ACTIVE",
                "createdAt": "2026-12-03T10:00:00Z",
                "updatedAt": "2026-12-03T10:00:00Z",
            }
        )
        for i in range(num_users):
            users_table.put_item(
                Item={
                    "userId": f"stu-{i}",
                    "fullName": f"Student {i}",
                    "email": f"stu{i}@load.test",
                    "role": "STUDENT",
                    "status": "ACTIVE",
                    "createdAt": "2026-12-03T10:00:00Z",
                    "updatedAt": "2026-12-03T10:00:00Z",
                }
            )

        def _ev(method, path, sub, body=None):
            return {
                "httpMethod": method,
                "path": path,
                "requestContext": {"authorizer": {"claims": {"sub": sub}}, "identity": {"sourceIp": "127.0.0.1"}},
                "body": json.dumps(body) if body is not None else None,
            }

        now = datetime.now(timezone.utc)
        exam_id = json.loads(
            exams_handler(
                _ev(
                    "POST",
                    "/exams",
                    "tch-load",
                    {
                        "title": "Load Test Exam",
                        "duration": 30,
                        "totalMarks": 2,
                        "passingMarks": 1,
                        "startTime": (now - timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M:%SZ"),
                        "endTime": (now + timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M:%SZ"),
                    },
                ),
                None,
            )["body"]
        )["data"]["examId"]

        q_id = json.loads(
            questions_handler(
                _ev(
                    "POST",
                    f"/exams/{exam_id}/questions",
                    "tch-load",
                    {
                        "questionText": "Load Q1?",
                        "options": [{"id": "a", "text": "Yes"}, {"id": "b", "text": "No"}],
                        "correctAnswer": "a",
                        "marks": 2,
                    },
                ),
                None,
            )["body"]
        )["data"]["questionId"]

        exams_handler(_ev("PUT", f"/exams/{exam_id}", "tch-load", {"status": "PUBLISHED"}), None)

        latencies_ms: list[float] = []
        errors = 0

        def _simulate_student(idx: int):
            nonlocal errors
            uid = f"stu-{idx}"
            local_lats = []

            t0 = time.perf_counter()
            r1 = attempts_handler(_ev("POST", "/attempts/start", uid, {"examId": exam_id}), None)
            local_lats.append((time.perf_counter() - t0) * 1000)
            if r1["statusCode"] != 201:
                return local_lats, 1
            att_id = json.loads(r1["body"])["data"]["attemptId"]

            t1 = time.perf_counter()
            r2 = attempts_handler(
                _ev("PUT", f"/attempts/{att_id}/answers", uid, {"answers": {q_id: "a"}}), None
            )
            local_lats.append((time.perf_counter() - t1) * 1000)
            if r2["statusCode"] != 200:
                return local_lats, 1

            t2 = time.perf_counter()
            r3 = attempts_handler(
                _ev("POST", f"/attempts/{att_id}/submit", uid, {"answers": {q_id: "a"}}), None
            )
            local_lats.append((time.perf_counter() - t2) * 1000)
            if r3["statusCode"] != 200:
                return local_lats, 1

            return local_lats, 0

        wall_start = time.perf_counter()
        with ThreadPoolExecutor(max_workers=25) as pool:
            for lats, err in pool.map(_simulate_student, range(num_users)):
                latencies_ms.extend(lats)
                errors += err
        wall_secs = time.perf_counter() - wall_start

        latencies_ms.sort()
        total_reqs = len(latencies_ms)
        return {
            "simulatedUsers": num_users,
            "totalRequests": total_reqs,
            "errors": errors,
            "wallTimeSeconds": round(wall_secs, 2),
            "throughputReqPerSec": round(total_reqs / wall_secs, 2) if wall_secs > 0 else 0,
            "p50Ms": _percentile(latencies_ms, 50),
            "p95Ms": _percentile(latencies_ms, 95),
            "p99Ms": _percentile(latencies_ms, 99),
            "maxMs": round(max(latencies_ms), 2) if latencies_ms else 0,
        }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--users", type=int, default=75)
    args = parser.parse_args()
    summary = run_local_load_test(args.users)
    print(json.dumps(summary, indent=2))
