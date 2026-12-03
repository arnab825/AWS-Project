"""Lambda handlers for teacher and examination-level analytics."""

import logging
from typing import Any

from boto3.dynamodb.conditions import Key

from backend.common.auth_utils import get_authenticated_user, require_role
from backend.common.config import EXAMS_TABLE, QUESTIONS_TABLE, RESULTS_TABLE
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


def get_teacher_analytics(event: dict[str, Any]) -> dict[str, Any]:
    """GET /analytics/teacher - Summary metrics across a teacher's examinations."""
    caller = require_role(get_authenticated_user(event), ["TEACHER", "ADMIN"])

    exams_table = get_table(EXAMS_TABLE)
    if caller["role"] == "ADMIN":
        exams = exams_table.scan().get("Items", [])
    else:
        exams = exams_table.query(
            IndexName="TeacherExamsIndex",
            KeyConditionExpression=Key("teacherId").eq(caller["userId"]),
        ).get("Items", [])

    total_exams = len(exams)
    published_exams = sum(1 for e in exams if e.get("status") == "PUBLISHED")
    draft_exams = sum(1 for e in exams if e.get("status") == "DRAFT")

    results_table = get_table(RESULTS_TABLE)
    all_percentages: list[float] = []
    completed_attempts = 0
    unique_students: set[str] = set()

    for ex in exams:
        ex_results = results_table.query(
            IndexName="ExamResultsIndex",
            KeyConditionExpression=Key("examId").eq(ex["examId"]),
        ).get("Items", [])
        completed_attempts += len(ex_results)
        for r in ex_results:
            all_percentages.append(float(r.get("percentage", 0)))
            if r.get("studentId"):
                unique_students.add(r["studentId"])

    avg_percentage = round(sum(all_percentages) / len(all_percentages), 2) if all_percentages else 0.0

    return success_response(
        data={
            "totalExams": total_exams,
            "publishedExams": published_exams,
            "draftExams": draft_exams,
            "totalEnrolledStudents": len(unique_students),
            "completedAttempts": completed_attempts,
            "averagePercentage": avg_percentage,
        }
    )


def get_exam_analytics(event: dict[str, Any]) -> dict[str, Any]:
    """GET /analytics/exams/{examId} - Score distribution, pass rate, and question stats."""
    caller = require_role(get_authenticated_user(event), ["TEACHER", "ADMIN"])
    path_params = event.get("pathParameters") or {}
    exam_id = path_params.get("examId") or (event.get("path") or "").rstrip("/").split("/")[-1]
    if not exam_id:
        raise BadRequestError("Missing examId.")

    exam = get_table(EXAMS_TABLE).get_item(Key={"examId": exam_id}).get("Item")
    if not exam:
        raise NotFoundError("Examination not found.")
    if caller["role"] == "TEACHER" and exam.get("teacherId") != caller["userId"]:
        raise ForbiddenError("You can only view analytics for your own examinations.")

    results = get_table(RESULTS_TABLE).query(
        IndexName="ExamResultsIndex",
        KeyConditionExpression=Key("examId").eq(exam_id),
        ScanIndexForward=False,
    ).get("Items", [])

    questions = get_table(QUESTIONS_TABLE).query(
        KeyConditionExpression=Key("examId").eq(exam_id)
    ).get("Items", [])

    total_subs = len(results)
    if total_subs == 0:
        return success_response(
            data={
                "examId": exam_id,
                "examTitle": exam.get("title", ""),
                "totalSubmissions": 0,
                "averageScore": 0,
                "highestScore": 0,
                "lowestScore": 0,
                "passPercentage": 0,
                "scoreDistribution": {
                    "0-20%": 0,
                    "21-40%": 0,
                    "41-60%": 0,
                    "61-80%": 0,
                    "81-100%": 0,
                },
                "questionStats": [],
                "results": [],
            }
        )

    scores = [float(r.get("obtainedMarks", 0)) for r in results]
    pass_count = sum(1 for r in results if r.get("resultStatus") == "PASS")

    buckets = {"0-20%": 0, "21-40%": 0, "41-60%": 0, "61-80%": 0, "81-100%": 0}
    q_correct_counts: dict[str, int] = {}
    q_attempt_counts: dict[str, int] = {}

    for r in results:
        pct = float(r.get("percentage", 0))
        if pct <= 20:
            buckets["0-20%"] += 1
        elif pct <= 40:
            buckets["21-40%"] += 1
        elif pct <= 60:
            buckets["41-60%"] += 1
        elif pct <= 80:
            buckets["61-80%"] += 1
        else:
            buckets["81-100%"] += 1

        for qb in r.get("questionBreakdown", []):
            qid = qb.get("questionId")
            if not qid:
                continue
            q_attempt_counts[qid] = q_attempt_counts.get(qid, 0) + 1
            if qb.get("outcome") == "CORRECT":
                q_correct_counts[qid] = q_correct_counts.get(qid, 0) + 1

    question_stats = []
    for q in questions:
        qid = q["questionId"]
        attempts = q_attempt_counts.get(qid, 0)
        correct = q_correct_counts.get(qid, 0)
        correct_pct = round((correct / attempts) * 100, 2) if attempts > 0 else 0.0
        question_stats.append(
            {
                "questionId": qid,
                "questionText": q.get("questionText", ""),
                "difficulty": q.get("difficulty", "MEDIUM"),
                "attempts": attempts,
                "correctCount": correct,
                "correctPercentage": correct_pct,
            }
        )

    return success_response(
        data={
            "examId": exam_id,
            "examTitle": exam.get("title", ""),
            "totalSubmissions": total_subs,
            "averageScore": round(sum(scores) / total_subs, 2),
            "highestScore": max(scores),
            "lowestScore": min(scores),
            "passPercentage": round((pass_count / total_subs) * 100, 2),
            "scoreDistribution": buckets,
            "questionStats": question_stats,
            "results": results,
        }
    )


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """API Gateway proxy handler for /analytics/* endpoints."""
    try:
        method = (event.get("httpMethod") or "").upper()
        path = event.get("path") or ""

        if method == "OPTIONS":
            return success_response(data={})
        if method == "GET" and path.rstrip("/").endswith("/analytics/teacher"):
            return get_teacher_analytics(event)
        if method == "GET" and "/analytics/exams/" in path:
            return get_exam_analytics(event)

        raise NotFoundError(f"Route {method} {path} not found.")
    except Exception as exc:
        logger.exception("Analytics handler error")
        return handle_exception(exc)
