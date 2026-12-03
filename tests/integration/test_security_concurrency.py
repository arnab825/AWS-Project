"""Integration tests for concurrent submissions, DB failure recovery, and security."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
from unittest.mock import patch

from botocore.exceptions import ClientError

from backend.attempts.handler import lambda_handler as attempts_handler
from backend.exams.handler import lambda_handler as exams_handler
from backend.questions.handler import lambda_handler as questions_handler


def _event(method: str, path: str, sub: str = None, body: dict = None, raw_body: str = None) -> dict:
    ev = {
        "httpMethod": method,
        "path": path,
        "queryStringParameters": None,
        "requestContext": {"identity": {"sourceIp": "127.0.0.1"}},
        "body": raw_body if raw_body is not None else (json.dumps(body) if body is not None else None),
    }
    if sub:
        ev["requestContext"]["authorizer"] = {"claims": {"sub": sub}}
    return ev


def _seed_exam(ddb):
    for uid, role in [("tch-1", "TEACHER"), ("stu-1", "STUDENT")]:
        ddb.Table("ExamSystem-Users-test").put_item(
            Item={
                "userId": uid,
                "fullName": uid,
                "email": f"{uid}@edu.test",
                "role": role,
                "status": "ACTIVE",
                "createdAt": "2026-12-03T10:00:00Z",
                "updatedAt": "2026-12-03T10:00:00Z",
            }
        )
    now = datetime.now(timezone.utc)
    exam_id = json.loads(
        exams_handler(
            _event(
                "POST",
                "/exams",
                "tch-1",
                body={
                    "title": "Concurrency Exam",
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
            _event(
                "POST",
                f"/exams/{exam_id}/questions",
                "tch-1",
                body={
                    "questionText": "Serverless DB?",
                    "options": [{"id": "a", "text": "DynamoDB"}, {"id": "b", "text": "MySQL"}],
                    "correctAnswer": "a",
                    "marks": 2,
                },
            ),
            None,
        )["body"]
    )["data"]["questionId"]

    exams_handler(_event("PUT", f"/exams/{exam_id}", "tch-1", body={"status": "PUBLISHED"}), None)
    return exam_id, q_id


def test_concurrent_submissions_produce_single_result(aws_tables):
    exam_id, q_id = _seed_exam(aws_tables)
    attempt_id = json.loads(
        attempts_handler(_event("POST", "/attempts/start", "stu-1", body={"examId": exam_id}), None)[
            "body"
        ]
    )["data"]["attemptId"]

    def _submit():
        return attempts_handler(
            _event("POST", f"/attempts/{attempt_id}/submit", "stu-1", body={"answers": {q_id: "a"}}),
            None,
        )

    with ThreadPoolExecutor(max_workers=10) as pool:
        responses = list(pool.map(lambda _: _submit(), range(10)))

    status_codes = {r["statusCode"] for r in responses}
    assert status_codes.issubset({200, 409})
    assert 200 in status_codes

    results = aws_tables.Table("ExamSystem-Results-test").scan()["Items"]
    assert len(results) == 1


def test_database_failure_and_recovery(aws_tables):
    exam_id, q_id = _seed_exam(aws_tables)
    attempt_id = json.loads(
        attempts_handler(_event("POST", "/attempts/start", "stu-1", body={"examId": exam_id}), None)[
            "body"
        ]
    )["data"]["attemptId"]

    # Simulate transient DynamoDB failure during save_answers
    with patch("backend.attempts.handler.get_table") as mock_get_table:
        class _FailingTable:
            def get_item(self, **kwargs):
                raise ClientError(
                    {"Error": {"Code": "InternalServerError", "Message": "Simulated DDB outage"}},
                    "GetItem",
                )

        mock_get_table.return_value = _FailingTable()
        fail_resp = attempts_handler(
            _event("PUT", f"/attempts/{attempt_id}/answers", "stu-1", body={"answers": {q_id: "a"}}),
            None,
        )
        assert fail_resp["statusCode"] == 500
        assert json.loads(fail_resp["body"])["success"] is False

    # Attempt state remains IN_PROGRESS and subsequent retry succeeds
    retry_resp = attempts_handler(
        _event("PUT", f"/attempts/{attempt_id}/answers", "stu-1", body={"answers": {q_id: "a"}}),
        None,
    )
    assert retry_resp["statusCode"] == 200


def test_malformed_json_and_missing_auth(aws_tables):
    aws_tables.Table("ExamSystem-Users-test").put_item(
        Item={
            "userId": "stu-1",
            "fullName": "stu-1",
            "email": "stu-1@edu.test",
            "role": "STUDENT",
            "status": "ACTIVE",
            "createdAt": "2026-12-03T10:00:00Z",
            "updatedAt": "2026-12-03T10:00:00Z",
        }
    )
    bad_json = attempts_handler(
        _event("POST", "/attempts/start", "stu-1", raw_body="{bad-json"), None
    )
    assert bad_json["statusCode"] == 400

    no_auth = attempts_handler(_event("POST", "/attempts/start", sub=None, body={"examId": "x"}), None)
    assert no_auth["statusCode"] == 401
