"""Unit tests for authentication, profile management, and RBAC."""

import json

import pytest

from backend.auth.handler import lambda_handler, post_confirmation_trigger
from backend.common.auth_utils import require_role
from backend.common.responses import ForbiddenError


def _api_event(method: str, path: str, sub: str = None, body: dict = None) -> dict:
    event = {
        "httpMethod": method,
        "path": path,
        "requestContext": {"identity": {"sourceIp": "127.0.0.1"}},
        "body": json.dumps(body) if body is not None else None,
    }
    if sub:
        event["requestContext"]["authorizer"] = {"claims": {"sub": sub}}
    return event


def _cognito_event(sub: str, email: str, name: str, requested_role: str) -> dict:
    return {
        "userName": email,
        "request": {
            "userAttributes": {
                "sub": sub,
                "email": email,
                "name": name,
                "custom:requestedRole": requested_role,
            }
        },
    }


def test_post_confirmation_creates_active_student(aws_tables):
    event = _cognito_event("stu-1", "stu@edu.test", "Riya Sen", "STUDENT")
    post_confirmation_trigger(event, None)

    user = aws_tables.Table("ExamSystem-Users-test").get_item(Key={"userId": "stu-1"})["Item"]
    assert user["role"] == "STUDENT"
    assert user["status"] == "ACTIVE"
    assert user["email"] == "stu@edu.test"


def test_post_confirmation_creates_pending_teacher(aws_tables):
    event = _cognito_event("tch-1", "prof@edu.test", "Dr. Rao", "TEACHER")
    post_confirmation_trigger(event, None)

    user = aws_tables.Table("ExamSystem-Users-test").get_item(Key={"userId": "tch-1"})["Item"]
    assert user["role"] == "TEACHER"
    assert user["status"] == "PENDING_APPROVAL"


def test_post_confirmation_blocks_admin_self_registration(aws_tables):
    event = _cognito_event("usr-esc", "hacker@edu.test", "Attacker", "ADMIN")
    post_confirmation_trigger(event, None)

    user = aws_tables.Table("ExamSystem-Users-test").get_item(Key={"userId": "usr-esc"})["Item"]
    assert user["role"] == "STUDENT"
    assert user["status"] == "ACTIVE"


def test_post_confirmation_is_idempotent(aws_tables):
    event = _cognito_event("stu-dup", "dup@edu.test", "Dup User", "STUDENT")
    post_confirmation_trigger(event, None)
    post_confirmation_trigger(event, None)

    user = aws_tables.Table("ExamSystem-Users-test").get_item(Key={"userId": "stu-dup"})["Item"]
    assert user["userId"] == "stu-dup"


def test_get_my_profile_success_and_unauthenticated(aws_tables):
    post_confirmation_trigger(_cognito_event("stu-2", "s2@edu.test", "Kiran", "STUDENT"), None)

    ok_resp = lambda_handler(_api_event("GET", "/users/me", sub="stu-2"), None)
    assert ok_resp["statusCode"] == 200
    payload = json.loads(ok_resp["body"])
    assert payload["success"] is True
    assert payload["data"]["email"] == "s2@edu.test"

    unauth_resp = lambda_handler(_api_event("GET", "/users/me", sub=None), None)
    assert unauth_resp["statusCode"] == 401


def test_update_profile_allows_name_and_blocks_role_escalation(aws_tables):
    post_confirmation_trigger(_cognito_event("stu-3", "s3@edu.test", "Old Name", "STUDENT"), None)

    resp = lambda_handler(
        _api_event(
            "PUT",
            "/users/profile",
            sub="stu-3",
            body={"fullName": "New Name", "department": "MCA"},
        ),
        None,
    )
    assert resp["statusCode"] == 200
    data = json.loads(resp["body"])["data"]
    assert data["fullName"] == "New Name"
    assert data["department"] == "MCA"

    tamper_resp = lambda_handler(
        _api_event(
            "PUT",
            "/users/profile",
            sub="stu-3",
            body={"fullName": "New Name", "role": "ADMIN", "status": "ACTIVE"},
        ),
        None,
    )
    assert tamper_resp["statusCode"] == 403


def test_require_role_enforces_teacher_approval_and_status(aws_tables):
    pending_teacher = {"userId": "t1", "role": "TEACHER", "status": "PENDING_APPROVAL"}
    with pytest.raises(ForbiddenError) as exc_info:
        require_role(pending_teacher, ["TEACHER", "ADMIN"])
    assert exc_info.value.code == "TEACHER_PENDING_APPROVAL"

    deactivated = {"userId": "s1", "role": "STUDENT", "status": "DEACTIVATED"}
    with pytest.raises(ForbiddenError) as exc_info2:
        require_role(deactivated, ["STUDENT"])
    assert exc_info2.value.code == "ACCOUNT_INACTIVE"

    student = {"userId": "s2", "role": "STUDENT", "status": "ACTIVE"}
    with pytest.raises(ForbiddenError):
        require_role(student, ["TEACHER"])

    active_teacher = {"userId": "t2", "role": "TEACHER", "status": "ACTIVE"}
    assert require_role(active_teacher, ["TEACHER"]) == active_teacher
