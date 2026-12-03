"""Lambda handlers for the server-authoritative examination engine."""

from datetime import datetime, timedelta, timezone
import logging
import random
from typing import Any
import uuid

from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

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
from backend.common.validators import parse_json_body
from backend.results.evaluator import evaluate_and_persist_result, get_result_by_attempt

logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)


def _parse_iso(ts: str) -> datetime:
    if ts.endswith("Z"):
        ts = ts[:-1] + "+00:00"
    dt = datetime.fromisoformat(ts)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _format_iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _sanitize_question(q: dict[str, Any]) -> dict[str, Any]:
    """Strip correctAnswer and explanation so answer keys never reach students."""
    return {
        "questionId": q["questionId"],
        "questionText": q["questionText"],
        "options": q["options"],
        "marks": q["marks"],
        "negativeMarks": q.get("negativeMarks", 0),
        "difficulty": q.get("difficulty", "MEDIUM"),
    }


def _extract_attempt_id(event: dict[str, Any], from_end: int = 1) -> str:
    path_params = event.get("pathParameters") or {}
    if path_params.get("attemptId"):
        return path_params["attemptId"]
    parts = [p for p in (event.get("path") or "").split("/") if p]
    if len(parts) < from_end:
        raise BadRequestError("Missing attemptId.")
    return parts[-from_end]


def _validate_answers_payload(
    answers: Any,
    marked: Any,
    q_map: dict[str, dict[str, Any]],
    allowed_order: list[str],
) -> tuple[dict[str, str], list[str]]:
    if not isinstance(answers, dict):
        raise BadRequestError("'answers' must be an object mapping questionId to optionId.")
    allowed_set = set(allowed_order)
    cleaned_answers: dict[str, str] = {}
    for q_id, opt_id in answers.items():
        if q_id not in allowed_set or q_id not in q_map:
            raise BadRequestError(f"Invalid questionId '{q_id}' for this attempt.")
        if opt_id is None or opt_id == "":
            continue
        valid_opt_ids = {o["id"] for o in q_map[q_id].get("options", [])}
        if opt_id not in valid_opt_ids:
            raise BadRequestError(f"Invalid option '{opt_id}' for question '{q_id}'.")
        cleaned_answers[q_id] = opt_id

    cleaned_marked: list[str] = []
    if marked is not None:
        if not isinstance(marked, list):
            raise BadRequestError("'markedForReview' must be a list of question IDs.")
        for q_id in marked:
            if q_id not in allowed_set:
                raise BadRequestError(f"Invalid questionId '{q_id}' in markedForReview.")
            if q_id not in cleaned_marked:
                cleaned_marked.append(q_id)

    return cleaned_answers, cleaned_marked


def start_attempt(event: dict[str, Any]) -> dict[str, Any]:
    """POST /attempts/start - Create a server-authoritative exam attempt."""
    caller = require_role(get_authenticated_user(event), ["STUDENT"])
    body = parse_json_body(event)
    exam_id = body.get("examId")
    if not exam_id:
        raise BadRequestError("'examId' is required.")

    exam = get_table(EXAMS_TABLE).get_item(Key={"examId": exam_id}).get("Item")
    if not exam or exam.get("status") != "PUBLISHED":
        raise NotFoundError("Published examination not found.")

    now_dt = datetime.now(timezone.utc)
    start_dt = _parse_iso(exam["startTime"])
    end_dt = _parse_iso(exam["endTime"])
    if now_dt < start_dt:
        raise ForbiddenError("Examination has not started yet.")
    if now_dt >= end_dt:
        raise ForbiddenError("Examination window has closed.")

    questions = get_table(QUESTIONS_TABLE).query(
        KeyConditionExpression=Key("examId").eq(exam_id)
    ).get("Items", [])
    if not questions:
        raise BadRequestError("Examination has no questions configured.")

    q_ids = [q["questionId"] for q in questions]
    if exam.get("randomizeQuestions"):
        random.shuffle(q_ids)
    sel_count = exam.get("questionSelectionCount")
    if sel_count and int(sel_count) < len(q_ids):
        q_ids = q_ids[: int(sel_count)]

    q_map = {q["questionId"]: q for q in questions}
    ordered_questions = [_sanitize_question(q_map[qid]) for qid in q_ids]

    duration_mins = int(exam["duration"])
    expires_dt = min(now_dt + timedelta(minutes=duration_mins), end_dt)

    attempt_id = str(uuid.uuid4())
    now_iso = _format_iso(now_dt)
    expires_iso = _format_iso(expires_dt)

    attempt_item = {
        "attemptId": attempt_id,
        "examId": exam_id,
        "studentId": caller["userId"],
        "questionOrder": q_ids,
        "answers": {},
        "markedForReview": [],
        "startedAt": now_iso,
        "expiresAt": expires_iso,
        "submittedAt": None,
        "status": "IN_PROGRESS",
    }
    get_table(ATTEMPTS_TABLE).put_item(Item=attempt_item)

    write_audit_log(
        entity_type="ATTEMPT",
        actor_id=caller["userId"],
        actor_role=caller["role"],
        action="ATTEMPT_STARTED",
        target_id=attempt_id,
        details={"examId": exam_id, "expiresAt": expires_iso},
        ip_address=get_source_ip(event),
    )

    return success_response(
        data={
            "attemptId": attempt_id,
            "examId": exam_id,
            "examTitle": exam.get("title", ""),
            "instructions": exam.get("instructions", ""),
            "startedAt": now_iso,
            "expiresAt": expires_iso,
            "remainingSeconds": max(0, int((expires_dt - now_dt).total_seconds())),
            "status": "IN_PROGRESS",
            "answers": {},
            "markedForReview": [],
            "questions": ordered_questions,
        },
        status_code=201,
    )


def get_attempt(event: dict[str, Any]) -> dict[str, Any]:
    """GET /attempts/{attemptId} - Retrieve attempt state and sanitized questions."""
    caller = require_role(get_authenticated_user(event), ["STUDENT", "TEACHER", "ADMIN"])
    attempt_id = _extract_attempt_id(event, 1)

    attempt = get_table(ATTEMPTS_TABLE).get_item(Key={"attemptId": attempt_id}).get("Item")
    if not attempt:
        raise NotFoundError("Attempt not found.")

    exam = get_table(EXAMS_TABLE).get_item(Key={"examId": attempt["examId"]}).get("Item")
    if caller["role"] == "STUDENT" and attempt["studentId"] != caller["userId"]:
        raise ForbiddenError("You can only access your own attempts.")
    if caller["role"] == "TEACHER" and (not exam or exam.get("teacherId") != caller["userId"]):
        raise ForbiddenError("You can only view attempts for your own examinations.")

    questions = get_table(QUESTIONS_TABLE).query(
        KeyConditionExpression=Key("examId").eq(attempt["examId"])
    ).get("Items", [])
    q_map = {q["questionId"]: q for q in questions}
    q_order = attempt.get("questionOrder") or list(q_map.keys())
    sanitized = [_sanitize_question(q_map[qid]) for qid in q_order if qid in q_map]

    now_dt = datetime.now(timezone.utc)
    exp_dt = _parse_iso(attempt["expiresAt"])
    remaining = max(0, int((exp_dt - now_dt).total_seconds()))

    return success_response(
        data={
            "attemptId": attempt["attemptId"],
            "examId": attempt["examId"],
            "examTitle": (exam or {}).get("title", ""),
            "startedAt": attempt["startedAt"],
            "expiresAt": attempt["expiresAt"],
            "submittedAt": attempt.get("submittedAt"),
            "remainingSeconds": remaining,
            "status": attempt["status"],
            "answers": attempt.get("answers") or {},
            "markedForReview": attempt.get("markedForReview") or [],
            "questions": sanitized,
        }
    )


def save_answers(event: dict[str, Any]) -> dict[str, Any]:
    """PUT /attempts/{attemptId}/answers - Persist answers while IN_PROGRESS and before expiry."""
    caller = require_role(get_authenticated_user(event), ["STUDENT"])
    attempt_id = _extract_attempt_id(event, 2)
    body = parse_json_body(event)

    attempts_table = get_table(ATTEMPTS_TABLE)
    attempt = attempts_table.get_item(Key={"attemptId": attempt_id}).get("Item")
    if not attempt:
        raise NotFoundError("Attempt not found.")
    if attempt["studentId"] != caller["userId"]:
        raise ForbiddenError("You can only update your own attempt.")

    questions = get_table(QUESTIONS_TABLE).query(
        KeyConditionExpression=Key("examId").eq(attempt["examId"])
    ).get("Items", [])
    q_map = {q["questionId"]: q for q in questions}
    cleaned_answers, cleaned_marked = _validate_answers_payload(
        body.get("answers", {}),
        body.get("markedForReview", attempt.get("markedForReview", [])),
        q_map,
        attempt.get("questionOrder") or [],
    )

    now_iso = utc_now_iso()
    try:
        attempts_table.update_item(
            Key={"attemptId": attempt_id},
            UpdateExpression="SET answers = :ans, markedForReview = :mfr",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={
                ":ans": cleaned_answers,
                ":mfr": cleaned_marked,
                ":sid": caller["userId"],
                ":in_prog": "IN_PROGRESS",
                ":now": now_iso,
            },
            ConditionExpression=(
                "attribute_exists(attemptId) AND studentId = :sid "
                "AND #s = :in_prog AND expiresAt >= :now"
            ),
        )
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
            if attempt.get("status") != "IN_PROGRESS":
                raise ConflictError("Attempt has already been finalized.", code="ATTEMPT_FINALIZED") from exc
            raise ConflictError("Examination deadline has expired.", code="ATTEMPT_EXPIRED") from exc
        raise

    return success_response(
        data={"attemptId": attempt_id, "savedAt": now_iso},
        message="Answers saved.",
    )


def submit_attempt(event: dict[str, Any]) -> dict[str, Any]:
    """POST /attempts/{attemptId}/submit - Idempotently finalize and evaluate attempt."""
    caller = require_role(get_authenticated_user(event), ["STUDENT"])
    attempt_id = _extract_attempt_id(event, 2)
    body = parse_json_body(event)

    attempts_table = get_table(ATTEMPTS_TABLE)
    attempt = attempts_table.get_item(Key={"attemptId": attempt_id}).get("Item")
    if not attempt:
        raise NotFoundError("Attempt not found.")
    if attempt["studentId"] != caller["userId"]:
        raise ForbiddenError("You can only submit your own attempt.")

    # Idempotency: if already submitted/evaluated, return existing result
    if attempt.get("status") in ("SUBMITTED", "EVALUATED"):
        existing_result = get_result_by_attempt(attempt_id)
        if existing_result:
            return success_response(
                data={"result": existing_result, "alreadySubmitted": True},
                message="Attempt already submitted.",
            )

    now_iso = utc_now_iso()
    final_answers = attempt.get("answers") or {}
    if "answers" in body:
        questions = get_table(QUESTIONS_TABLE).query(
            KeyConditionExpression=Key("examId").eq(attempt["examId"])
        ).get("Items", [])
        q_map = {q["questionId"]: q for q in questions}
        final_answers, _ = _validate_answers_payload(
            body["answers"], None, q_map, attempt.get("questionOrder") or []
        )

    try:
        updated_resp = attempts_table.update_item(
            Key={"attemptId": attempt_id},
            UpdateExpression="SET #s = :submitted, submittedAt = :now, answers = :ans",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={
                ":submitted": "SUBMITTED",
                ":now": now_iso,
                ":ans": final_answers,
                ":sid": caller["userId"],
                ":in_prog": "IN_PROGRESS",
            },
            ConditionExpression=(
                "attribute_exists(attemptId) AND studentId = :sid "
                "AND #s = :in_prog AND expiresAt >= :now"
            ),
            ReturnValues="ALL_NEW",
        )
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
            # Re-read to distinguish concurrent duplicate submit vs expiry
            latest = attempts_table.get_item(Key={"attemptId": attempt_id}).get("Item") or {}
            if latest.get("status") in ("SUBMITTED", "EVALUATED"):
                existing_result = get_result_by_attempt(attempt_id)
                if existing_result:
                    return success_response(
                        data={"result": existing_result, "alreadySubmitted": True},
                        message="Attempt already submitted.",
                    )
                raise ConflictError("Attempt submission is already in progress.", code="CONCURRENT_SUBMISSION") from exc
            raise ConflictError(
                "Examination deadline has expired. Submissions after expiry are rejected.",
                code="ATTEMPT_EXPIRED",
            ) from exc
        raise

    submitted_attempt = updated_resp["Attributes"]
    exam = get_table(EXAMS_TABLE).get_item(Key={"examId": submitted_attempt["examId"]}).get("Item")
    result = evaluate_and_persist_result(submitted_attempt, exam, caller)

    attempts_table.update_item(
        Key={"attemptId": attempt_id},
        UpdateExpression="SET #s = :evaluated",
        ExpressionAttributeNames={"#s": "status"},
        ExpressionAttributeValues={":evaluated": "EVALUATED"},
    )

    write_audit_log(
        entity_type="ATTEMPT",
        actor_id=caller["userId"],
        actor_role=caller["role"],
        action="ATTEMPT_SUBMITTED_AND_EVALUATED",
        target_id=attempt_id,
        details={"resultId": result["resultId"], "obtainedMarks": str(result["obtainedMarks"])},
        ip_address=get_source_ip(event),
    )

    return success_response(
        data={"result": result, "alreadySubmitted": False},
        message="Examination submitted and evaluated.",
    )


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """API Gateway proxy handler for /attempts/* endpoints."""
    try:
        method = (event.get("httpMethod") or "").upper()
        path = event.get("path") or ""

        if method == "OPTIONS":
            return success_response(data={})
        if method == "POST" and path.rstrip("/").endswith("/attempts/start"):
            return start_attempt(event)
        if method == "PUT" and path.rstrip("/").endswith("/answers") and "/attempts/" in path:
            return save_answers(event)
        if method == "POST" and path.rstrip("/").endswith("/submit") and "/attempts/" in path:
            return submit_attempt(event)
        if method == "GET" and "/attempts/" in path:
            return get_attempt(event)

        raise NotFoundError(f"Route {method} {path} not found.")
    except Exception as exc:
        logger.exception("Attempts handler error")
        return handle_exception(exc)
