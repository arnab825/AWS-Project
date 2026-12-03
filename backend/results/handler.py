"""Lambda handlers for result retrieval and downloadable CSV reports."""

import csv
import io
import logging
from typing import Any

from boto3.dynamodb.conditions import Key

from backend.common.auth_utils import get_authenticated_user, require_role
from backend.common.config import EXAMS_TABLE, FRONTEND_ORIGIN, RESULTS_TABLE
from backend.common.db import get_table
from backend.common.responses import (
    BadRequestError,
    ForbiddenError,
    NotFoundError,
    handle_exception,
    success_response,
)

logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)


def _assert_result_access(result: dict[str, Any], caller: dict[str, Any]) -> None:
    role = caller["role"]
    if role == "ADMIN":
        return
    if role == "STUDENT":
        if result.get("studentId") != caller["userId"]:
            raise ForbiddenError("You can only access your own results.")
        return
    if role == "TEACHER":
        exam = get_table(EXAMS_TABLE).get_item(Key={"examId": result["examId"]}).get("Item")
        if not exam or exam.get("teacherId") != caller["userId"]:
            raise ForbiddenError("You can only access results for your own examinations.")
        return
    raise ForbiddenError("Access denied.")


def list_results(event: dict[str, Any]) -> dict[str, Any]:
    """GET /results - List caller's results (or all results for Admin)."""
    caller = require_role(get_authenticated_user(event), ["STUDENT", "ADMIN"])
    results_table = get_table(RESULTS_TABLE)

    if caller["role"] == "STUDENT":
        items = results_table.query(
            IndexName="StudentResultsIndex",
            KeyConditionExpression=Key("studentId").eq(caller["userId"]),
            ScanIndexForward=False,
        ).get("Items", [])
    else:
        items = results_table.scan().get("Items", [])
        items.sort(key=lambda r: r.get("evaluatedAt", ""), reverse=True)

    return success_response(data={"results": items, "count": len(items)})


def get_result(event: dict[str, Any]) -> dict[str, Any]:
    """GET /results/{resultId} - Retrieve detailed result breakdown."""
    caller = require_role(get_authenticated_user(event), ["STUDENT", "TEACHER", "ADMIN"])
    path_params = event.get("pathParameters") or {}
    result_id = path_params.get("resultId") or (event.get("path") or "").rstrip("/").split("/")[-1]
    if not result_id:
        raise BadRequestError("Missing resultId.")

    result = get_table(RESULTS_TABLE).get_item(Key={"resultId": result_id}).get("Item")
    if not result:
        raise NotFoundError("Result not found.")
    _assert_result_access(result, caller)
    return success_response(data=result)


def list_exam_results(event: dict[str, Any]) -> dict[str, Any]:
    """GET /exams/{examId}/results - List all student results for an exam (Teacher/Admin)."""
    caller = require_role(get_authenticated_user(event), ["TEACHER", "ADMIN"])
    path_params = event.get("pathParameters") or {}
    parts = [p for p in (event.get("path") or "").split("/") if p]
    exam_id = path_params.get("examId") or (parts[-2] if len(parts) >= 3 else "")
    if not exam_id:
        raise BadRequestError("Missing examId.")

    exam = get_table(EXAMS_TABLE).get_item(Key={"examId": exam_id}).get("Item")
    if not exam:
        raise NotFoundError("Examination not found.")
    if caller["role"] == "TEACHER" and exam.get("teacherId") != caller["userId"]:
        raise ForbiddenError("You can only view results for your own examinations.")

    items = get_table(RESULTS_TABLE).query(
        IndexName="ExamResultsIndex",
        KeyConditionExpression=Key("examId").eq(exam_id),
        ScanIndexForward=False,
    ).get("Items", [])
    return success_response(data={"results": items, "count": len(items)})


def download_result_report(event: dict[str, Any]) -> dict[str, Any]:
    """GET /results/{resultId}/report - Download CSV report for an authorized result."""
    caller = require_role(get_authenticated_user(event), ["STUDENT", "TEACHER", "ADMIN"])
    path_params = event.get("pathParameters") or {}
    parts = [p for p in (event.get("path") or "").split("/") if p]
    result_id = path_params.get("resultId") or (parts[-2] if len(parts) >= 3 else "")
    if not result_id:
        raise BadRequestError("Missing resultId.")

    result = get_table(RESULTS_TABLE).get_item(Key={"resultId": result_id}).get("Item")
    if not result:
        raise NotFoundError("Result not found.")
    _assert_result_access(result, caller)

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Result Report", result.get("examTitle", "")])
    writer.writerow(["Result ID", result["resultId"]])
    writer.writerow(["Attempt ID", result["attemptId"]])
    writer.writerow(["Student ID", result["studentId"]])
    writer.writerow(["Score", f"{result['obtainedMarks']} / {result['totalMarks']}"])
    writer.writerow(["Percentage", f"{result['percentage']}%"])
    writer.writerow(["Status", result["resultStatus"]])
    writer.writerow(["Evaluated At", result["evaluatedAt"]])
    writer.writerow([])
    writer.writerow(["Question", "Selected Option", "Correct Option", "Outcome", "Marks Awarded"])
    for item in result.get("questionBreakdown", []):
        writer.writerow([
            item.get("questionText", ""),
            item.get("selectedOption") or "Unanswered",
            item.get("correctAnswer", ""),
            item.get("outcome", ""),
            item.get("marksAwarded", 0),
        ])

    return {
        "statusCode": 200,
        "headers": {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": f'attachment; filename="result-{result_id}.csv"',
            "Access-Control-Allow-Origin": FRONTEND_ORIGIN,
            "Access-Control-Allow-Headers": "Content-Type,Authorization",
        },
        "body": buf.getvalue(),
    }


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """API Gateway proxy handler for /results/* and /exams/{examId}/results."""
    try:
        method = (event.get("httpMethod") or "").upper()
        path = event.get("path") or ""

        if method == "OPTIONS":
            return success_response(data={})
        if method == "GET" and path.rstrip("/").endswith("/results") and "/exams/" in path:
            return list_exam_results(event)
        if method == "GET" and path.rstrip("/").endswith("/report") and "/results/" in path:
            return download_result_report(event)
        if method == "GET" and path.rstrip("/").endswith("/results"):
            return list_results(event)
        if method == "GET" and "/results/" in path:
            return get_result(event)

        raise NotFoundError(f"Route {method} {path} not found.")
    except Exception as exc:
        logger.exception("Results handler error")
        return handle_exception(exc)
