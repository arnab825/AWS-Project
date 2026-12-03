"""Lambda handlers for MCQ question management (teacher/admin only)."""

from decimal import Decimal
import logging
from typing import Any
import uuid

from boto3.dynamodb.conditions import Key

from backend.common.auth_utils import get_authenticated_user, get_source_ip, require_role
from backend.common.config import EXAMS_TABLE, QUESTIONS_TABLE
from backend.common.db import get_table, utc_now_iso, write_audit_log
from backend.common.responses import (
    BadRequestError,
    ForbiddenError,
    NotFoundError,
    handle_exception,
    success_response,
)
from backend.common.validators import parse_json_body, require_non_empty_str

logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)

_ALLOWED_DIFFICULTIES = {"EASY", "MEDIUM", "HARD"}


def _get_exam_and_check_owner(exam_id: str, caller: dict[str, Any]) -> dict[str, Any]:
    exam = get_table(EXAMS_TABLE).get_item(Key={"examId": exam_id}).get("Item")
    if not exam:
        raise NotFoundError("Examination not found.")
    if caller["role"] != "ADMIN" and exam.get("teacherId") != caller["userId"]:
        raise ForbiddenError("You can only manage questions for examinations you own.")
    return exam


def _validate_options(options: Any, correct_answer: Any) -> tuple[list[dict[str, str]], str]:
    if not isinstance(options, list) or len(options) < 2 or len(options) > 6:
        raise BadRequestError("'options' must be a list of 2 to 6 choices.")
    cleaned: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    for opt in options:
        if not isinstance(opt, dict):
            raise BadRequestError("Each option must be an object with 'id' and 'text'.")
        opt_id = require_non_empty_str(opt.get("id"), "option.id", max_len=32)
        opt_text = require_non_empty_str(opt.get("text"), "option.text", max_len=500)
        if opt_id in seen_ids:
            raise BadRequestError(f"Duplicate option id '{opt_id}'.")
        seen_ids.add(opt_id)
        cleaned.append({"id": opt_id, "text": opt_text})

    ans = require_non_empty_str(correct_answer, "correctAnswer", max_len=32)
    if ans not in seen_ids:
        raise BadRequestError("'correctAnswer' must match one of the option IDs.")
    return cleaned, ans


def _to_decimal(val: Any, field: str, min_val: float = 0) -> Decimal:
    try:
        dec = Decimal(str(val))
    except Exception as exc:
        raise BadRequestError(f"'{field}' must be a valid number.") from exc
    if dec < Decimal(str(min_val)):
        raise BadRequestError(f"'{field}' must be >= {min_val}.")
    return dec


def _extract_exam_id_from_questions_path(event: dict[str, Any]) -> str:
    path_params = event.get("pathParameters") or {}
    if path_params.get("examId"):
        return path_params["examId"]
    parts = [p for p in (event.get("path") or "").split("/") if p]
    if len(parts) >= 3 and parts[-1] == "questions":
        return parts[-2]
    raise BadRequestError("Missing examId.")


def _extract_question_id(event: dict[str, Any]) -> str:
    path_params = event.get("pathParameters") or {}
    if path_params.get("questionId"):
        return path_params["questionId"]
    parts = [p for p in (event.get("path") or "").split("/") if p]
    if len(parts) >= 2:
        return parts[-1]
    raise BadRequestError("Missing questionId.")


def create_question(event: dict[str, Any]) -> dict[str, Any]:
    """POST /exams/{examId}/questions - Add an MCQ question to an exam."""
    caller = require_role(get_authenticated_user(event), ["TEACHER", "ADMIN"])
    exam_id = _extract_exam_id_from_questions_path(event)
    _get_exam_and_check_owner(exam_id, caller)

    body = parse_json_body(event)
    q_text = require_non_empty_str(body.get("questionText"), "questionText", max_len=2000)
    options, correct_answer = _validate_options(body.get("options"), body.get("correctAnswer"))
    marks = _to_decimal(body.get("marks", 1), "marks", min_val=0.25)
    negative_marks = _to_decimal(body.get("negativeMarks", 0), "negativeMarks", min_val=0)
    explanation = (body.get("explanation") or "").strip()[:2000]
    difficulty = (body.get("difficulty") or "MEDIUM").strip().upper()
    if difficulty not in _ALLOWED_DIFFICULTIES:
        raise BadRequestError("Invalid difficulty. Use EASY, MEDIUM, or HARD.")

    question_id = str(uuid.uuid4())
    now = utc_now_iso()
    item = {
        "examId": exam_id,
        "questionId": question_id,
        "questionText": q_text,
        "options": options,
        "correctAnswer": correct_answer,
        "marks": marks,
        "negativeMarks": negative_marks,
        "explanation": explanation,
        "difficulty": difficulty,
        "createdAt": now,
        "updatedAt": now,
    }
    get_table(QUESTIONS_TABLE).put_item(Item=item)

    write_audit_log(
        entity_type="EXAM",
        actor_id=caller["userId"],
        actor_role=caller["role"],
        action="QUESTION_CREATED",
        target_id=f"{exam_id}#{question_id}",
        ip_address=get_source_ip(event),
    )
    return success_response(data=item, status_code=201, message="Question added.")


def list_exam_questions(event: dict[str, Any]) -> dict[str, Any]:
    """GET /exams/{examId}/questions - List questions with answers (Teacher/Admin only)."""
    caller = require_role(get_authenticated_user(event), ["TEACHER", "ADMIN"])
    exam_id = _extract_exam_id_from_questions_path(event)
    _get_exam_and_check_owner(exam_id, caller)

    items = get_table(QUESTIONS_TABLE).query(
        KeyConditionExpression=Key("examId").eq(exam_id)
    ).get("Items", [])
    items.sort(key=lambda q: q.get("createdAt", ""))
    return success_response(data={"questions": items, "count": len(items)})


def update_question(event: dict[str, Any]) -> dict[str, Any]:
    """PUT /questions/{questionId} - Update an MCQ question."""
    caller = require_role(get_authenticated_user(event), ["TEACHER", "ADMIN"])
    question_id = _extract_question_id(event)
    body = parse_json_body(event)
    params = event.get("queryStringParameters") or {}
    exam_id = body.get("examId") or params.get("examId")
    if not exam_id:
        raise BadRequestError("'examId' is required to update a question.")

    _get_exam_and_check_owner(exam_id, caller)
    questions_table = get_table(QUESTIONS_TABLE)
    existing = questions_table.get_item(
        Key={"examId": exam_id, "questionId": question_id}
    ).get("Item")
    if not existing:
        raise NotFoundError("Question not found.")

    updates: dict[str, Any] = {}
    if "questionText" in body:
        updates["questionText"] = require_non_empty_str(body["questionText"], "questionText", max_len=2000)
    if "options" in body or "correctAnswer" in body:
        new_opts = body.get("options", existing["options"])
        new_ans = body.get("correctAnswer", existing["correctAnswer"])
        cleaned_opts, cleaned_ans = _validate_options(new_opts, new_ans)
        updates["options"] = cleaned_opts
        updates["correctAnswer"] = cleaned_ans
    if "marks" in body:
        updates["marks"] = _to_decimal(body["marks"], "marks", min_val=0.25)
    if "negativeMarks" in body:
        updates["negativeMarks"] = _to_decimal(body["negativeMarks"], "negativeMarks", min_val=0)
    if "explanation" in body:
        updates["explanation"] = (body["explanation"] or "").strip()[:2000]
    if "difficulty" in body:
        diff = (body["difficulty"] or "").strip().upper()
        if diff not in _ALLOWED_DIFFICULTIES:
            raise BadRequestError("Invalid difficulty.")
        updates["difficulty"] = diff

    if not updates:
        raise BadRequestError("No valid fields provided for update.")

    updates["updatedAt"] = utc_now_iso()
    expr_parts = []
    expr_names: dict[str, str] = {}
    expr_values: dict[str, Any] = {}
    for idx, (k, v) in enumerate(updates.items()):
        expr_parts.append(f"#k{idx} = :v{idx}")
        expr_names[f"#k{idx}"] = k
        expr_values[f":v{idx}"] = v

    resp = questions_table.update_item(
        Key={"examId": exam_id, "questionId": question_id},
        UpdateExpression="SET " + ", ".join(expr_parts),
        ExpressionAttributeNames=expr_names,
        ExpressionAttributeValues=expr_values,
        ConditionExpression="attribute_exists(questionId)",
        ReturnValues="ALL_NEW",
    )
    return success_response(data=resp.get("Attributes"), message="Question updated.")


def delete_question(event: dict[str, Any]) -> dict[str, Any]:
    """DELETE /questions/{questionId} - Delete an MCQ question."""
    caller = require_role(get_authenticated_user(event), ["TEACHER", "ADMIN"])
    question_id = _extract_question_id(event)
    params = event.get("queryStringParameters") or {}
    body = parse_json_body(event)
    exam_id = params.get("examId") or body.get("examId")
    if not exam_id:
        raise BadRequestError("'examId' query parameter is required.")

    _get_exam_and_check_owner(exam_id, caller)
    questions_table = get_table(QUESTIONS_TABLE)
    existing = questions_table.get_item(
        Key={"examId": exam_id, "questionId": question_id}
    ).get("Item")
    if not existing:
        raise NotFoundError("Question not found.")

    questions_table.delete_item(Key={"examId": exam_id, "questionId": question_id})
    return success_response(data={"questionId": question_id}, message="Question deleted.")


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """API Gateway proxy handler for question endpoints."""
    try:
        method = (event.get("httpMethod") or "").upper()
        path = event.get("path") or ""

        if method == "OPTIONS":
            return success_response(data={})
        if method == "POST" and path.endswith("/questions") and "/exams/" in path:
            return create_question(event)
        if method == "GET" and path.endswith("/questions") and "/exams/" in path:
            return list_exam_questions(event)
        if method == "PUT" and "/questions/" in path:
            return update_question(event)
        if method == "DELETE" and "/questions/" in path:
            return delete_question(event)

        raise NotFoundError(f"Route {method} {path} not found.")
    except Exception as exc:
        logger.exception("Questions handler error")
        return handle_exception(exc)
