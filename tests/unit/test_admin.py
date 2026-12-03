"""Unit tests for administrator user management, teacher approvals, and audit logs."""

import json

from backend.admin.handler import lambda_handler


def _seed_user(ddb, user_id: str, role: str, status: str, email: str):
    ddb.Table("ExamSystem-Users-test").put_item(
        Item={
            "userId": user_id,
            "fullName": f"User {user_id}",
            "email": email,
            "role": role,
            "status": status,
            "department": "MCA",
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


def test_non_admin_blocked_from_admin_routes(aws_tables):
    _seed_user(aws_tables, "stu-1", "STUDENT", "ACTIVE", "stu1@edu.test")
    _seed_user(aws_tables, "tch-1", "TEACHER", "ACTIVE", "tch1@edu.test")

    for uid in ("stu-1", "tch-1"):
        resp = lambda_handler(_event("GET", "/admin/users", sub=uid), None)
        assert resp["statusCode"] == 403


def test_admin_lists_and_filters_users(aws_tables):
    _seed_user(aws_tables, "adm-1", "ADMIN", "ACTIVE", "adm@edu.test")
    _seed_user(aws_tables, "stu-1", "STUDENT", "ACTIVE", "s1@edu.test")
    _seed_user(aws_tables, "tch-1", "TEACHER", "PENDING_APPROVAL", "t1@edu.test")

    all_resp = lambda_handler(_event("GET", "/admin/users", sub="adm-1"), None)
    assert all_resp["statusCode"] == 200
    assert json.loads(all_resp["body"])["data"]["count"] == 3

    pending_resp = lambda_handler(
        _event("GET", "/admin/users", sub="adm-1", query={"role": "TEACHER", "status": "PENDING_APPROVAL"}),
        None,
    )
    assert pending_resp["statusCode"] == 200
    data = json.loads(pending_resp["body"])["data"]
    assert data["count"] == 1
    assert data["users"][0]["userId"] == "tch-1"


def test_admin_approves_and_rejects_teacher(aws_tables):
    _seed_user(aws_tables, "adm-1", "ADMIN", "ACTIVE", "adm@edu.test")
    _seed_user(aws_tables, "tch-1", "TEACHER", "PENDING_APPROVAL", "t1@edu.test")
    _seed_user(aws_tables, "stu-1", "STUDENT", "ACTIVE", "s1@edu.test")

    approve_resp = lambda_handler(
        _event("PUT", "/admin/teachers/tch-1/approval", sub="adm-1", body={"decision": "APPROVE"}),
        None,
    )
    assert approve_resp["statusCode"] == 200
    assert json.loads(approve_resp["body"])["data"]["status"] == "ACTIVE"

    reject_student = lambda_handler(
        _event("PUT", "/admin/teachers/stu-1/approval", sub="adm-1", body={"decision": "REJECT"}),
        None,
    )
    assert reject_student["statusCode"] == 400


def test_admin_updates_user_status_and_cannot_deactivate_self(aws_tables):
    _seed_user(aws_tables, "adm-1", "ADMIN", "ACTIVE", "adm@edu.test")
    _seed_user(aws_tables, "stu-1", "STUDENT", "ACTIVE", "s1@edu.test")

    deact_resp = lambda_handler(
        _event("PUT", "/admin/users/stu-1/status", sub="adm-1", body={"status": "DEACTIVATED"}),
        None,
    )
    assert deact_resp["statusCode"] == 200
    assert json.loads(deact_resp["body"])["data"]["status"] == "DEACTIVATED"

    self_deact = lambda_handler(
        _event("PUT", "/admin/users/adm-1/status", sub="adm-1", body={"status": "DEACTIVATED"}),
        None,
    )
    assert self_deact["statusCode"] == 400


def test_admin_overview_and_audit_logs(aws_tables):
    _seed_user(aws_tables, "adm-1", "ADMIN", "ACTIVE", "adm@edu.test")
    _seed_user(aws_tables, "tch-1", "TEACHER", "PENDING_APPROVAL", "t1@edu.test")
    _seed_user(aws_tables, "stu-1", "STUDENT", "ACTIVE", "s1@edu.test")

    lambda_handler(
        _event("PUT", "/admin/teachers/tch-1/approval", sub="adm-1", body={"decision": "APPROVE"}),
        None,
    )

    overview_resp = lambda_handler(_event("GET", "/admin/overview", sub="adm-1"), None)
    assert overview_resp["statusCode"] == 200
    overview = json.loads(overview_resp["body"])["data"]
    assert overview["totalUsers"] == 3
    assert overview["totalStudents"] == 1
    assert overview["totalTeachers"] == 1
    assert overview["pendingTeacherApprovals"] == 0
    assert len(overview["recentActivity"]) >= 1

    logs_resp = lambda_handler(_event("GET", "/admin/audit-logs", sub="adm-1"), None)
    assert logs_resp["statusCode"] == 200
    assert json.loads(logs_resp["body"])["data"]["count"] >= 1
