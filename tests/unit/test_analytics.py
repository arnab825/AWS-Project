"""Unit tests for teacher and examination-level analytics."""

from datetime import datetime, timedelta, timezone
import json

from backend.analytics.handler import lambda_handler as analytics_handler
from backend.attempts.handler import lambda_handler as attempts_handler
from backend.exams.handler import lambda_handler as exams_handler
from backend.questions.handler import lambda_handler as questions_handler


def _event(method: str, path: str, sub: str, body: dict = None) -> dict:
    return {
        "httpMethod": method,
        "path": path,
        "queryStringParameters": None,
        "requestContext": {
            "identity": {"sourceIp": "127.0.0.1"},
            "authorizer": {"claims": {"sub": sub}},
        },
        "body": json.dumps(body) if body is not None else None,
    }


def test_teacher_and_exam_analytics(aws_tables):
    for uid, role in [
        ("tch-1", "TEACHER"),
        ("tch-2", "TEACHER"),
        ("stu-1", "STUDENT"),
        ("stu-2", "STUDENT"),
    ]:
        aws_tables.Table("ExamSystem-Users-test").put_item(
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
                    "title": "Analytics Quiz",
                    "duration": 20,
                    "totalMarks": 2,
                    "passingMarks": 1,
                    "negativeMarking": False,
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
                    "questionText": "2 + 2 = ?",
                    "options": [{"id": "a", "text": "4"}, {"id": "b", "text": "5"}],
                    "correctAnswer": "a",
                    "marks": 2,
                },
            ),
            None,
        )["body"]
    )["data"]["questionId"]

    exams_handler(_event("PUT", f"/exams/{exam_id}", "tch-1", body={"status": "PUBLISHED"}), None)

    # stu-1 answers correctly (2/2, PASS), stu-2 answers incorrectly (0/2, FAIL)
    for stu, ans in [("stu-1", "a"), ("stu-2", "b")]:
        att_id = json.loads(
            attempts_handler(_event("POST", "/attempts/start", stu, body={"examId": exam_id}), None)[
                "body"
            ]
        )["data"]["attemptId"]
        attempts_handler(
            _event("POST", f"/attempts/{att_id}/submit", stu, body={"answers": {q_id: ans}}), None
        )

    # Student blocked from analytics
    assert analytics_handler(_event("GET", "/analytics/teacher", "stu-1"), None)["statusCode"] == 403
    # Other teacher blocked from exam analytics
    assert (
        analytics_handler(_event("GET", f"/analytics/exams/{exam_id}", "tch-2"), None)["statusCode"]
        == 403
    )

    t_resp = analytics_handler(_event("GET", "/analytics/teacher", "tch-1"), None)
    assert t_resp["statusCode"] == 200
    t_data = json.loads(t_resp["body"])["data"]
    assert t_data["totalExams"] == 1
    assert t_data["completedAttempts"] == 2
    assert t_data["averagePercentage"] == 50.0

    e_resp = analytics_handler(_event("GET", f"/analytics/exams/{exam_id}", "tch-1"), None)
    assert e_resp["statusCode"] == 200
    e_data = json.loads(e_resp["body"])["data"]
    assert e_data["totalSubmissions"] == 2
    assert e_data["averageScore"] == 1.0
    assert e_data["highestScore"] == 2.0
    assert e_data["lowestScore"] == 0.0
    assert e_data["passPercentage"] == 50.0
    assert e_data["questionStats"][0]["correctPercentage"] == 50.0
