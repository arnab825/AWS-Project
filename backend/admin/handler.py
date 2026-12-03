"""Lambda handlers for administrator user governance, approvals, overview, and audit logs."""

import logging
from typing import Any

from boto3.dynamodb.conditions import Key

from backend.common.auth_utils import get_authenticated_user, get_source_ip, require_role
from backend.common.config import AUDIT_LOGS_TABLE, EXAMS_TABLE, USERS_TABLE
from backend.common.db import get_table, utc_now_iso, write_audit_log
from backend.common.responses import (
    BadRequestError,
    NotFoundError,
    handle_exception,
    success_response,
)
from backend.common.validators import parse_json_body

logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)

_ALLOWED_ROLES = {"ADMIN", "TEACHER", "STUDENT"}
_ALLOWED_STATUSES = {"ACTIVE", "PENDING_APPROVAL", "REJECTED", "DEACTIVATED"}
_AUDIT_ENTITY_TYPES = ("USER", "EXAM", "ATTEMPT", "ADMIN")


def _extract_path_param(event: dict[str, Any], index_from_end: int) -> str:
    path_params = event.get("pathParameters") or {}
    if "userId" in path_params and path_params["userId"]:
        return path_params["userId"]
    parts = [p for p in (event.get("path") or "").split("/") if p]
    if len(parts) < index_from_end:
        raise BadRequestError("Missing path parameter.")
    return parts[-index_from_end]


def list_users(event: dict[str, Any]) -> dict[str, Any]:
    """GET /admin/users - List users with optional role and status filters."""
    caller = require_role(get_authenticated_user(event), ["ADMIN"])
    params = event.get("queryStringParameters") or {}
    role_filter = (params.get("role") or "").strip().upper()
    status_filter = (params.get("status") or "").strip().upper()

    users_table = get_table(USERS_TABLE)
    if role_filter:
        if role_filter not in _ALLOWED_ROLES:
            raise BadRequestError("Invalid role filter.")
        resp = users_table.query(
            IndexName="RoleStatusIndex",
            KeyConditionExpression=Key("role").eq(role_filter),
            ScanIndexForward=False,
        )
        items = resp.get("Items", [])
    else:
        resp = users_table.scan()
        items = resp.get("Items", [])

    if status_filter:
        if status_filter not in _ALLOWED_STATUSES:
            raise BadRequestError("Invalid status filter.")
        items = [u for u in items if u.get("status") == status_filter]

    items.sort(key=lambda u: u.get("createdAt", ""), reverse=True)
    logger.info("Admin %s listed %d users", caller["userId"], len(items))
    return success_response(data={"users": items, "count": len(items)})


def approve_or_reject_teacher(event: dict[str, Any]) -> dict[str, Any]:
    """PUT /admin/teachers/{userId}/approval - Approve or reject a teacher account."""
    caller = require_role(get_authenticated_user(event), ["ADMIN"])
    target_user_id = _extract_path_param(event, 2)
    body = parse_json_body(event)
    decision = (body.get("decision") or body.get("status") or "").strip().upper()

    if decision in {"APPROVE", "APPROVED", "ACTIVE"}:
        new_status = "ACTIVE"
        action_name = "TEACHER_APPROVED"
    elif decision in {"REJECT", "REJECTED"}:
        new_status = "REJECTED"
        action_name = "TEACHER_REJECTED"
    else:
        raise BadRequestError("Invalid decision. Use 'APPROVE' or 'REJECT'.")

    users_table = get_table(USERS_TABLE)
    existing = users_table.get_item(Key={"userId": target_user_id}).get("Item")
    if not existing:
        raise NotFoundError("Target user not found.")
    if existing.get("role") != "TEACHER":
        raise BadRequestError("Approval workflow applies only to TEACHER accounts.")

    now = utc_now_iso()
    resp = users_table.update_item(
        Key={"userId": target_user_id},
        UpdateExpression="SET #s = :status, updatedAt = :now",
        ExpressionAttributeNames={"#s": "status"},
        ExpressionAttributeValues={":status": new_status, ":now": now},
        ConditionExpression="attribute_exists(userId)",
        ReturnValues="ALL_NEW",
    )

    write_audit_log(
        entity_type="ADMIN",
        actor_id=caller["userId"],
        actor_role=caller["role"],
        action=action_name,
        target_id=target_user_id,
        details={"previousStatus": existing.get("status"), "newStatus": new_status},
        ip_address=get_source_ip(event),
    )
    return success_response(
        data=resp.get("Attributes"),
        message=f"Teacher account {new_status.lower()}.",
    )


def update_user_status_or_role(event: dict[str, Any]) -> dict[str, Any]:
    """PUT /admin/users/{userId}/status - Activate/deactivate user or update role."""
    caller = require_role(get_authenticated_user(event), ["ADMIN"])
    target_user_id = _extract_path_param(event, 2)
    body = parse_json_body(event)

    new_status = (body.get("status") or "").strip().upper()
    new_role = (body.get("role") or "").strip().upper()

    if not new_status and not new_role:
        raise BadRequestError("Provide 'status' and/or 'role' to update.")
    if new_status and new_status not in _ALLOWED_STATUSES:
        raise BadRequestError("Invalid status value.")
    if new_role and new_role not in _ALLOWED_ROLES:
        raise BadRequestError("Invalid role value.")

    if target_user_id == caller["userId"] and new_status and new_status != "ACTIVE":
        raise BadRequestError("Administrators cannot deactivate their own account.")

    users_table = get_table(USERS_TABLE)
    existing = users_table.get_item(Key={"userId": target_user_id}).get("Item")
    if not existing:
        raise NotFoundError("Target user not found.")

    now = utc_now_iso()
    expr_parts = ["updatedAt = :now"]
    expr_names: dict[str, str] = {}
    expr_values: dict[str, Any] = {":now": now}

    if new_status:
        expr_parts.append("#s = :status")
        expr_names["#s"] = "status"
        expr_values[":status"] = new_status
    if new_role:
        expr_parts.append("#r = :role")
        expr_names["#r"] = "role"
        expr_values[":role"] = new_role

    update_kwargs: dict[str, Any] = {
        "Key": {"userId": target_user_id},
        "UpdateExpression": "SET " + ", ".join(expr_parts),
        "ExpressionAttributeValues": expr_values,
        "ExpressionAttributeNames": expr_names,
        "ConditionExpression": "attribute_exists(userId)",
        "ReturnValues": "ALL_NEW",
    }
    resp = users_table.update_item(**update_kwargs)

    write_audit_log(
        entity_type="ADMIN",
        actor_id=caller["userId"],
        actor_role=caller["role"],
        action="USER_ACCOUNT_UPDATED",
        target_id=target_user_id,
        details={
            "previousStatus": existing.get("status"),
            "newStatus": new_status or existing.get("status"),
            "previousRole": existing.get("role"),
            "newRole": new_role or existing.get("role"),
        },
        ip_address=get_source_ip(event),
    )
    return success_response(data=resp.get("Attributes"), message="User updated successfully.")


def list_audit_logs(event: dict[str, Any]) -> dict[str, Any]:
    """GET /admin/audit-logs - Query recent audit logs."""
    require_role(get_authenticated_user(event), ["ADMIN"])
    params = event.get("queryStringParameters") or {}
    entity_type = (params.get("entityType") or "ALL").strip().upper()
    limit = min(int(params.get("limit") or 50), 100)

    audit_table = get_table(AUDIT_LOGS_TABLE)
    types_to_query = _AUDIT_ENTITY_TYPES if entity_type == "ALL" else (entity_type,)

    logs: list[dict[str, Any]] = []
    for et in types_to_query:
        if et not in _AUDIT_ENTITY_TYPES:
            raise BadRequestError("Invalid entityType filter.")
        resp = audit_table.query(
            KeyConditionExpression=Key("entityType").eq(et),
            ScanIndexForward=False,
            Limit=limit,
        )
        logs.extend(resp.get("Items", []))

    logs.sort(key=lambda item: item.get("createdAt", ""), reverse=True)
    return success_response(data={"logs": logs[:limit], "count": len(logs[:limit])})


def get_admin_overview(event: dict[str, Any]) -> dict[str, Any]:
    """GET /admin/overview - Platform-wide counts and recent activity."""
    require_role(get_authenticated_user(event), ["ADMIN"])

    users = get_table(USERS_TABLE).scan().get("Items", [])
    total_users = len(users)
    total_students = sum(1 for u in users if u.get("role") == "STUDENT")
    total_teachers = sum(1 for u in users if u.get("role") == "TEACHER")
    pending_teachers = sum(
        1 for u in users if u.get("role") == "TEACHER" and u.get("status") == "PENDING_APPROVAL"
    )

    exams = get_table(EXAMS_TABLE).scan().get("Items", [])
    total_exams = len(exams)
    active_exams = sum(1 for e in exams if e.get("status") == "PUBLISHED")

    audit_table = get_table(AUDIT_LOGS_TABLE)
    recent_logs: list[dict[str, Any]] = []
    for et in _AUDIT_ENTITY_TYPES:
        resp = audit_table.query(
            KeyConditionExpression=Key("entityType").eq(et),
            ScanIndexForward=False,
            Limit=5,
        )
        recent_logs.extend(resp.get("Items", []))
    recent_logs.sort(key=lambda item: item.get("createdAt", ""), reverse=True)

    return success_response(
        data={
            "totalUsers": total_users,
            "totalStudents": total_students,
            "totalTeachers": total_teachers,
            "pendingTeacherApprovals": pending_teachers,
            "totalExams": total_exams,
            "activeExams": active_exams,
            "recentActivity": recent_logs[:10],
        }
    )


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """API Gateway proxy handler for /admin/* endpoints."""
    try:
        method = (event.get("httpMethod") or "").upper()
        path = event.get("path") or ""

        if method == "OPTIONS":
            return success_response(data={})
        if method == "GET" and path.endswith("/admin/users"):
            return list_users(event)
        if method == "GET" and path.endswith("/admin/audit-logs"):
            return list_audit_logs(event)
        if method == "GET" and path.endswith("/admin/overview"):
            return get_admin_overview(event)
        if method == "PUT" and path.endswith("/approval") and "/admin/teachers/" in path:
            return approve_or_reject_teacher(event)
        if method == "PUT" and path.endswith("/status") and "/admin/users/" in path:
            return update_user_status_or_role(event)

        raise NotFoundError(f"Route {method} {path} not found.")
    except Exception as exc:
        logger.exception("Admin handler error")
        return handle_exception(exc)
