"""Unit tests for exam CRUD, publishing rules, question management, and ownership."""

import json

from backend.exams.handler import lambda_handler as exams_handler
from backend.questions.handler import lambda_handler as questions_handler


def _seed_user(ddb, user_id: str, role: str, status: str = "ACTIVE"):
    ddb.Table("ExamSystem-Users-test").put_item(
        Item={
            "userId": user_id,
            "fullName": f"User {user_id}",
            "email": f"{user_id}@edu.test",
            "role": role,
            "status": status,
            "createdAt": "2026-12-03T10:00:00Z",
            "updatedAt": "2026-12-03T10:00:00Z",
        }
    )


def _event(method: str, path: str, sub: str, body: dict = None, query: dict = None) -> dict:
    return {
        "httpMethod": method,
        "path": path,
        "queryStringParameters": query,
        "requestContext": {
            "identity": {"sourceIp": "127.0.0.1"},
            "authorizer": {"claims": {"sub": sub}},
        },
        "body": json.dumps(body) if body is not None else None,
    }


def _sample_exam_payload():
    return {
        "title": "AWS Serverless Quiz",
        "description": "Cloud computing fundamentals",
        "instructions": "Answer all MCQs.",
        "duration": 30,
        "totalMarks": 10,
        "passingMarks": 4,
        "negativeMarking": True,
        "randomizeQuestions": True,
        "startTime": "2026-12-10T09:00:00Z",
        "endTime": "2026-12-10T18:00:00Z",
    }


def _sample_question_payload():
    return {
        "questionText": "Which service runs Python functions without managing servers?",
        "options": [
            {"id": "a", "text": "Amazon EC2"},
            {"id": "b", "text": "AWS Lambda"},
            {"id": "c", "text": "Amazon EBS"},
        ],
        "correctAnswer": "b",
        "marks": 2,
        "negativeMarks": 0.5,
        "explanation": "AWS Lambda is serverless compute.",
        "difficulty": "EASY",
    }


def test_pending_teacher_cannot_create_exam(aws_tables):
    _seed_user(aws_tables, "tch-pending", "TEACHER", "PENDING_APPROVAL")
    resp = exams_handler(
        _event("POST", "/exams", "tch-pending", body=_sample_exam_payload()), None
    )
    assert resp["statusCode"] == 403
    assert json.loads(resp["body"])["error"]["code"] == "TEACHER_PENDING_APPROVAL"


def test_exam_lifecycle_publish_requires_question_and_student_visibility(aws_tables):
    _seed_user(aws_tables, "tch-1", "TEACHER", "ACTIVE")
    _seed_user(aws_tables, "stu-1", "STUDENT", "ACTIVE")

    create_resp = exams_handler(
        _event("POST", "/exams", "tch-1", body=_sample_exam_payload()), None
    )
    assert create_resp["statusCode"] == 201
    exam = json.loads(create_resp["body"])["data"]
    exam_id = exam["examId"]
    assert exam["status"] == "DRAFT"

    # Student cannot see DRAFT exams
    stu_list = exams_handler(_event("GET", "/exams", "stu-1"), None)
    assert json.loads(stu_list["body"])["data"]["count"] == 0

    # Cannot publish with 0 questions
    pub_fail = exams_handler(
        _event("PUT", f"/exams/{exam_id}", "tch-1", body={"status": "PUBLISHED"}), None
    )
    assert pub_fail["statusCode"] == 400

    # Add a question
    q_resp = questions_handler(
        _event("POST", f"/exams/{exam_id}/questions", "tch-1", body=_sample_question_payload()),
        None,
    )
    assert q_resp["statusCode"] == 201

    # Now publish succeeds
    pub_ok = exams_handler(
        _event("PUT", f"/exams/{exam_id}", "tch-1", body={"status": "PUBLISHED"}), None
    )
    assert pub_ok["statusCode"] == 200
    assert json.loads(pub_ok["body"])["data"]["status"] == "PUBLISHED"

    # Student sees published exam, but NEVER teacher question bank with correctAnswer
    stu_list_after = exams_handler(_event("GET", "/exams", "stu-1"), None)
    assert json.loads(stu_list_after["body"])["data"]["count"] == 1

    stu_q_resp = questions_handler(
        _event("GET", f"/exams/{exam_id}/questions", "stu-1"), None
    )
    assert stu_q_resp["statusCode"] == 403


def test_cross_teacher_ownership_enforced(aws_tables):
    _seed_user(aws_tables, "tch-1", "TEACHER", "ACTIVE")
    _seed_user(aws_tables, "tch-2", "TEACHER", "ACTIVE")

    exam_id = json.loads(
        exams_handler(_event("POST", "/exams", "tch-1", body=_sample_exam_payload()), None)["body"]
    )["data"]["examId"]

    q_id = json.loads(
        questions_handler(
            _event("POST", f"/exams/{exam_id}/questions", "tch-1", body=_sample_question_payload()),
            None,
        )["body"]
    )["data"]["questionId"]

    # Teacher 2 cannot edit or delete Teacher 1's exam or question
    assert exams_handler(
        _event("PUT", f"/exams/{exam_id}", "tch-2", body={"title": "Hijacked"}), None
    )["statusCode"] == 403
    assert questions_handler(
        _event("PUT", f"/questions/{q_id}", "tch-2", body={"examId": exam_id, "marks": 5}), None
    )["statusCode"] == 403
    assert exams_handler(
        _event("DELETE", f"/exams/{exam_id}", "tch-2"), None
    )["statusCode"] == 403


def test_delete_exam_blocked_when_attempts_exist(aws_tables):
    _seed_user(aws_tables, "tch-1", "TEACHER", "ACTIVE")
    exam_id = json.loads(
        exams_handler(_event("POST", "/exams", "tch-1", body=_sample_exam_payload()), None)["body"]
    )["data"]["examId"]

    # Seed an attempt
    aws_tables.Table("ExamSystem-Attempts-test").put_item(
        Item={
            "attemptId": "att-1",
            "examId": exam_id,
            "studentId": "stu-1",
            "startedAt": "2026-12-10T10:00:00Z",
            "status": "IN_PROGRESS",
        }
    )

    del_blocked = exams_handler(_event("DELETE", f"/exams/{exam_id}", "tch-1"), None)
    assert del_blocked["statusCode"] == 409

    # Remove attempt and delete succeeds
    aws_tables.Table("ExamSystem-Attempts-test").delete_item(Key={"attemptId": "att-1"})
    del_ok = exams_handler(_event("DELETE", f"/exams/{exam_id}", "tch-1"), None)
    assert del_ok["statusCode"] == 200
