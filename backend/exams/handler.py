"""Lambda handlers for examination CRUD, scheduling, and publishing."""

from decimal import Decimal
import logging
from typing import Any
import uuid

from boto3.dynamodb.conditions import Key

from backend.common.auth_utils import get_authenticated_user, get_source_ip, require_role
from backend.common.config import ATTEMPTS_TABLE, EXAMS_TABLE, QUESTIONS_TABLE
from backend.common.db import get_table, utc_now_iso, write_audit_log
from backend.common.responses import (
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    handle_exception,
    success_response,
)
from backend.common.validators import parse_json_body, require_non_empty_str

logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)

_ALLOWED_EXAM_STATUSES = {"DRAFT", "PUBLISHED", "CLOSED"}


def _extract_exam_id(event: dict[str, Any]) -> str:
    path_params = event.get("pathParameters") or {}
    if path_params.get("examId"):
        return path_params["examId"]
    parts = [p for p in (event.get("path") or "").split("/") if p]
    if len(parts) < 2:
        raise BadRequestError("Missing examId.")
    return parts[-1]


def _to_decimal(val: Any, field: str, min_val: float = 0) -> Decimal:
    try:
        dec = Decimal(str(val))
    except Exception as exc:
        raise BadRequestError(f"'{field}' must be a valid number.") from exc
    if dec < Decimal(str(min_val)):
        raise BadRequestError(f"'{field}' must be >= {min_val}.")
    return dec


def _assert_exam_owner_or_admin(exam: dict[str, Any], caller: dict[str, Any]) -> None:
    if caller["role"] == "ADMIN":
        return
    if exam.get("teacherId") != caller["userId"]:
        raise ForbiddenError("You can only manage examinations you own.")


def create_exam(event: dict[str, Any]) -> dict[str, Any]:
    """POST /exams - Create a new examination in DRAFT status."""
    caller = require_role(get_authenticated_user(event), ["TEACHER", "ADMIN"])
    body = parse_json_body(event)

    title = require_non_empty_str(body.get("title"), "title", max_len=200)
    description = (body.get("description") or "").strip()[:2000]
    instructions = (body.get("instructions") or "").strip()[:4000]

    duration = int(_to_decimal(body.get("duration"), "duration", min_val=1))
    total_marks = _to_decimal(body.get("totalMarks"), "totalMarks", min_val=1)
    passing_marks = _to_decimal(body.get("passingMarks", 0), "passingMarks", min_val=0)
    if passing_marks > total_marks:
        raise BadRequestError("'passingMarks' cannot exceed 'totalMarks'.")

    start_time = require_non_empty_str(body.get("startTime"), "startTime", max_len=64)
    end_time = require_non_empty_str(body.get("endTime"), "endTime", max_len=64)
    if end_time <= start_time:
        raise BadRequestError("'endTime' must be after 'startTime'.")

    negative_marking = bool(body.get("negativeMarking", False))
    randomize_questions = bool(body.get("randomizeQuestions", False))
    q_count = body.get("questionSelectionCount")
    if q_count is not None and q_count != "":
        q_count = int(_to_decimal(q_count, "questionSelectionCount", min_val=1))
    else:
        q_count = None

    exam_id = str(uuid.uuid4())
    now = utc_now_iso()
    item: dict[str, Any] = {
        "examId": exam_id,
        "teacherId": caller["userId"],
        "title": title,
        "description": description,
        "instructions": instructions,
        "duration": duration,
        "totalMarks": total_marks,
        "passingMarks": passing_marks,
        "negativeMarking": negative_marking,
        "randomizeQuestions": randomize_questions,
        "startTime": start_time,
        "endTime": end_time,
        "status": "DRAFT",
        "createdAt": now,
        "updatedAt": now,
    }
    if q_count is not None:
        item["questionSelectionCount"] = q_count

    get_table(EXAMS_TABLE).put_item(Item=item)
    write_audit_log(
        entity_type="EXAM",
        actor_id=caller["userId"],
        actor_role=caller["role"],
        action="EXAM_CREATED",
        target_id=exam_id,
        details={"title": title},
        ip_address=get_source_ip(event),
    )
    return success_response(data=item, status_code=201, message="Examination created.")


def list_exams(event: dict[str, Any]) -> dict[str, Any]:
    """GET /exams - Role-scoped examination listing."""
    caller = require_role(get_authenticated_user(event), ["STUDENT", "TEACHER", "ADMIN"])
    exams_table = get_table(EXAMS_TABLE)
    role = caller["role"]

    if role == "STUDENT":
        resp = exams_table.query(
            IndexName="StatusScheduleIndex",
            KeyConditionExpression=Key("status").eq("PUBLISHED"),
        )
        items = resp.get("Items", [])
    elif role == "TEACHER":
        resp = exams_table.query(
            IndexName="TeacherExamsIndex",
            KeyConditionExpression=Key("teacherId").eq(caller["userId"]),
            ScanIndexForward=False,
        )
        items = resp.get("Items", [])
    else:
        items = exams_table.scan().get("Items", [])

    items.sort(key=lambda e: e.get("createdAt", ""), reverse=True)
    return success_response(data={"exams": items, "count": len(items)})


def get_exam(event: dict[str, Any]) -> dict[str, Any]:
    """GET /exams/{examId} - Fetch examination metadata."""
    caller = require_role(get_authenticated_user(event), ["STUDENT", "TEACHER", "ADMIN"])
    exam_id = _extract_exam_id(event)

    exam = get_table(EXAMS_TABLE).get_item(Key={"examId": exam_id}).get("Item")
    if not exam:
        raise NotFoundError("Examination not found.")

    if caller["role"] == "STUDENT":
        if exam.get("status") != "PUBLISHED":
            raise ForbiddenError("This examination is not available.")
    elif caller["role"] == "TEACHER":
        _assert_exam_owner_or_admin(exam, caller)

    return success_response(data=exam)


def update_exam(event: dict[str, Any]) -> dict[str, Any]:
    """PUT /exams/{examId} - Update examination configuration or publish status."""
    caller = require_role(get_authenticated_user(event), ["TEACHER", "ADMIN"])
    exam_id = _extract_exam_id(event)
    body = parse_json_body(event)

    exams_table = get_table(EXAMS_TABLE)
    exam = exams_table.get_item(Key={"examId": exam_id}).get("Item")
    if not exam:
        raise NotFoundError("Examination not found.")
    _assert_exam_owner_or_admin(exam, caller)

    updates: dict[str, Any] = {}
    if "title" in body:
        updates["title"] = require_non_empty_str(body["title"], "title", max_len=200)
    if "description" in body:
        updates["description"] = (body["description"] or "").strip()[:2000]
    if "instructions" in body:
        updates["instructions"] = (body["instructions"] or "").strip()[:4000]
    if "duration" in body:
        updates["duration"] = int(_to_decimal(body["duration"], "duration", min_val=1))
    if "totalMarks" in body:
        updates["totalMarks"] = _to_decimal(body["totalMarks"], "totalMarks", min_val=1)
    if "passingMarks" in body:
        updates["passingMarks"] = _to_decimal(body["passingMarks"], "passingMarks", min_val=0)
    if "negativeMarking" in body:
        updates["negativeMarking"] = bool(body["negativeMarking"])
    if "randomizeQuestions" in body:
        updates["randomizeQuestions"] = bool(body["randomizeQuestions"])
    if "startTime" in body:
        updates["startTime"] = require_non_empty_str(body["startTime"], "startTime", max_len=64)
    if "endTime" in body:
        updates["endTime"] = require_non_empty_str(body["endTime"], "endTime", max_len=64)
    if "status" in body:
        new_status = (body["status"] or "").strip().upper()
        if new_status not in _ALLOWED_EXAM_STATUSES:
            raise BadRequestError("Invalid examination status.")
        if new_status == "PUBLISHED":
            q_resp = get_table(QUESTIONS_TABLE).query(
                KeyConditionExpression=Key("examId").eq(exam_id),
                Select="COUNT",
            )
            if q_resp.get("Count", 0) < 1:
                raise BadRequestError("Cannot publish an examination with zero questions.")
        updates["status"] = new_status

    eff_total = updates.get("totalMarks", exam["totalMarks"])
    eff_pass = updates.get("passingMarks", exam["passingMarks"])
    if eff_pass > eff_total:
        raise BadRequestError("'passingMarks' cannot exceed 'totalMarks'.")

    eff_start = updates.get("startTime", exam["startTime"])
    eff_end = updates.get("endTime", exam["endTime"])
    if eff_end <= eff_start:
        raise BadRequestError("'endTime' must be after 'startTime'.")

    if not updates:
        raise BadRequestError("No valid fields provided for update.")

    updates["updatedAt"] = utc_now_iso()
    expr_parts = []
    expr_names: dict[str, str] = {}
    expr_values: dict[str, Any] = {}
    for idx, (k, v) in enumerate(updates.items()):
        name_ph = f"#k{idx}"
        val_ph = f":v{idx}"
        expr_parts.append(f"{name_ph} = {val_ph}")
        expr_names[name_ph] = k
        expr_values[val_ph] = v

    resp = exams_table.update_item(
        Key={"examId": exam_id},
        UpdateExpression="SET " + ", ".join(expr_parts),
        ExpressionAttributeNames=expr_names,
        ExpressionAttributeValues=expr_values,
        ConditionExpression="attribute_exists(examId)",
        ReturnValues="ALL_NEW",
    )

    write_audit_log(
        entity_type="EXAM",
        actor_id=caller["userId"],
        actor_role=caller["role"],
        action="EXAM_UPDATED",
        target_id=exam_id,
        details={"updatedFields": list(updates.keys())},
        ip_address=get_source_ip(event),
    )
    return success_response(data=resp.get("Attributes"), message="Examination updated.")


def delete_exam(event: dict[str, Any]) -> dict[str, Any]:
    """DELETE /exams/{examId} - Delete an exam if no attempts exist."""
    caller = require_role(get_authenticated_user(event), ["TEACHER", "ADMIN"])
    exam_id = _extract_exam_id(event)

    exams_table = get_table(EXAMS_TABLE)
    exam = exams_table.get_item(Key={"examId": exam_id}).get("Item")
    if not exam:
        raise NotFoundError("Examination not found.")
    _assert_exam_owner_or_admin(exam, caller)

    att_resp = get_table(ATTEMPTS_TABLE).query(
        IndexName="ExamAttemptsIndex",
        KeyConditionExpression=Key("examId").eq(exam_id),
        Select="COUNT",
        Limit=1,
    )
    if att_resp.get("Count", 0) > 0:
        raise ConflictError("Cannot delete an examination that already has student attempts.")

    # Delete associated questions first
    questions_table = get_table(QUESTIONS_TABLE)
    q_items = questions_table.query(
        KeyConditionExpression=Key("examId").eq(exam_id)
    ).get("Items", [])
    with questions_table.batch_writer() as batch:
        for q in q_items:
            batch.delete_item(Key={"examId": exam_id, "questionId": q["questionId"]})

    exams_table.delete_item(Key={"examId": exam_id})
    write_audit_log(
        entity_type="EXAM",
        actor_id=caller["userId"],
        actor_role=caller["role"],
        action="EXAM_DELETED",
        target_id=exam_id,
        details={"title": exam.get("title")},
        ip_address=get_source_ip(event),
    )
    return success_response(data={"examId": exam_id}, message="Examination deleted.")


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """API Gateway proxy handler for /exams/* endpoints."""
    try:
        method = (event.get("httpMethod") or "").upper()
        path = event.get("path") or ""

        if method == "OPTIONS":
            return success_response(data={})
        if method == "POST" and path.rstrip("/").endswith("/exams"):
            return create_exam(event)
        if method == "GET" and path.rstrip("/").endswith("/exams"):
            return list_exams(event)
        if method == "GET" and "/exams/" in path:
            return get_exam(event)
        if method == "PUT" and "/exams/" in path:
            return update_exam(event)
        if method == "DELETE" and "/exams/" in path:
            return delete_exam(event)

        raise NotFoundError(f"Route {method} {path} not found.")
    except Exception as exc:
        logger.exception("Exams handler error")
        return handle_exception(exc)
