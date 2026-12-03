"""Unit tests for the examination engine, timer expiry, evaluation, and result privacy."""

from datetime import datetime, timedelta, timezone
import json

from backend.attempts.handler import lambda_handler as attempts_handler
from backend.exams.handler import lambda_handler as exams_handler
from backend.questions.handler import lambda_handler as questions_handler
from backend.results.handler import lambda_handler as results_handler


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


def _setup_published_exam(ddb):
    for uid, role in [("tch-1", "TEACHER"), ("stu-1", "STUDENT"), ("stu-2", "STUDENT")]:
        ddb.Table("ExamSystem-Users-test").put_item(
            Item={
                "userId": uid,
                "fullName": f"User {uid}",
                "email": f"{uid}@edu.test",
                "role": role,
                "status": "ACTIVE",
                "createdAt": "2026-12-03T10:00:00Z",
                "updatedAt": "2026-12-03T10:00:00Z",
            }
        )

    now = datetime.now(timezone.utc)
    start_iso = (now - timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    end_iso = (now + timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ")

    exam_resp = exams_handler(
        _event(
            "POST",
            "/exams",
            "tch-1",
            body={
                "title": "Serverless Midterm",
                "description": "AWS",
                "instructions": "No cheating",
                "duration": 30,
                "totalMarks": 6,
                "passingMarks": 3,
                "negativeMarking": True,
                "randomizeQuestions": False,
                "startTime": start_iso,
                "endTime": end_iso,
            },
        ),
        None,
    )
    exam_id = json.loads(exam_resp["body"])["data"]["examId"]

    q_ids = []
    for idx, ans in enumerate(["a", "b", "c"], start=1):
        q_resp = questions_handler(
            _event(
                "POST",
                f"/exams/{exam_id}/questions",
                "tch-1",
                body={
                    "questionText": f"Question {idx}?",
                    "options": [
                        {"id": "a", "text": "Opt A"},
                        {"id": "b", "text": "Opt B"},
                        {"id": "c", "text": "Opt C"},
                    ],
                    "correctAnswer": ans,
                    "marks": 2,
                    "negativeMarks": 0.5,
                    "explanation": f"Answer is {ans}",
                },
            ),
            None,
        )
        q_ids.append(json.loads(q_resp["body"])["data"]["questionId"])

    exams_handler(_event("PUT", f"/exams/{exam_id}", "tch-1", body={"status": "PUBLISHED"}), None)
    return exam_id, q_ids


def test_start_attempt_sanitizes_answers_and_enforces_ownership(aws_tables):
    exam_id, _ = _setup_published_exam(aws_tables)

    start_resp = attempts_handler(
        _event("POST", "/attempts/start", "stu-1", body={"examId": exam_id}), None
    )
    assert start_resp["statusCode"] == 201
    data = json.loads(start_resp["body"])["data"]
    attempt_id = data["attemptId"]
    assert data["expiresAt"] > data["startedAt"]
    for q in data["questions"]:
        assert "correctAnswer" not in q
        assert "explanation" not in q

    # Student 2 cannot access or save to Student 1's attempt
    assert attempts_handler(_event("GET", f"/attempts/{attempt_id}", "stu-2"), None)["statusCode"] == 403
    assert (
        attempts_handler(
            _event("PUT", f"/attempts/{attempt_id}/answers", "stu-2", body={"answers": {}}), None
        )["statusCode"]
        == 403
    )


def test_save_answers_validation_and_timer_expiry(aws_tables):
    exam_id, q_ids = _setup_published_exam(aws_tables)
    attempt_id = json.loads(
        attempts_handler(_event("POST", "/attempts/start", "stu-1", body={"examId": exam_id}), None)[
            "body"
        ]
    )["data"]["attemptId"]

    # Invalid option rejected
    bad_save = attempts_handler(
        _event(
            "PUT",
            f"/attempts/{attempt_id}/answers",
            "stu-1",
            body={"answers": {q_ids[0]: "invalid_opt"}},
        ),
        None,
    )
    assert bad_save["statusCode"] == 400

    # Valid save succeeds
    ok_save = attempts_handler(
        _event(
            "PUT",
            f"/attempts/{attempt_id}/answers",
            "stu-1",
            body={"answers": {q_ids[0]: "a"}, "markedForReview": [q_ids[1]]},
        ),
        None,
    )
    assert ok_save["statusCode"] == 200

    # Force expiry in DynamoDB to simulate server-authoritative deadline passing
    past_iso = (datetime.now(timezone.utc) - timedelta(minutes=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    aws_tables.Table("ExamSystem-Attempts-test").update_item(
        Key={"attemptId": attempt_id},
        UpdateExpression="SET expiresAt = :exp",
        ExpressionAttributeValues={":exp": past_iso},
    )

    expired_save = attempts_handler(
        _event("PUT", f"/attempts/{attempt_id}/answers", "stu-1", body={"answers": {q_ids[0]: "b"}}),
        None,
    )
    assert expired_save["statusCode"] == 409
    assert json.loads(expired_save["body"])["error"]["code"] == "ATTEMPT_EXPIRED"

    expired_submit = attempts_handler(
        _event("POST", f"/attempts/{attempt_id}/submit", "stu-1", body={}), None
    )
    assert expired_submit["statusCode"] == 409


def test_evaluation_negative_marking_idempotency_and_result_privacy(aws_tables):
    exam_id, q_ids = _setup_published_exam(aws_tables)
    attempt_id = json.loads(
        attempts_handler(_event("POST", "/attempts/start", "stu-1", body={"examId": exam_id}), None)[
            "body"
        ]
    )["data"]["attemptId"]

    # Q1 correct (+2), Q2 incorrect (-0.5), Q3 unanswered (0) => 1.5 / 6 => FAIL (< 3)
    submit_1 = attempts_handler(
        _event(
            "POST",
            f"/attempts/{attempt_id}/submit",
            "stu-1",
            body={"answers": {q_ids[0]: "a", q_ids[1]: "a"}},
        ),
        None,
    )
    assert submit_1["statusCode"] == 200
    res_1 = json.loads(submit_1["body"])["data"]["result"]
    assert res_1["obtainedMarks"] == 1.5
    assert res_1["correctCount"] == 1
    assert res_1["incorrectCount"] == 1
    assert res_1["unansweredCount"] == 1
    assert res_1["resultStatus"] == "FAIL"

    # Duplicate submission is idempotent and returns same resultId
    submit_2 = attempts_handler(
        _event("POST", f"/attempts/{attempt_id}/submit", "stu-1", body={}), None
    )
    assert submit_2["statusCode"] == 200
    payload_2 = json.loads(submit_2["body"])["data"]
    assert payload_2["alreadySubmitted"] is True
    assert payload_2["result"]["resultId"] == res_1["resultId"]

    # Verify only 1 result persisted in DynamoDB
    all_results = aws_tables.Table("ExamSystem-Results-test").scan()["Items"]
    assert len(all_results) == 1

    # Student 2 cannot view or download Student 1's result
    result_id = res_1["resultId"]
    assert results_handler(_event("GET", f"/results/{result_id}", "stu-2"), None)["statusCode"] == 403
    assert (
        results_handler(_event("GET", f"/results/{result_id}/report", "stu-2"), None)["statusCode"]
        == 403
    )

    # Student 1 can download CSV report
    csv_resp = results_handler(_event("GET", f"/results/{result_id}/report", "stu-1"), None)
    assert csv_resp["statusCode"] == 200
    assert "text/csv" in csv_resp["headers"]["Content-Type"]
    assert "Serverless Midterm" in csv_resp["body"]
