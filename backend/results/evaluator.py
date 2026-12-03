"""Server-side objective evaluation, result persistence, and SES notification."""

from decimal import Decimal, ROUND_HALF_UP
import logging
from typing import Any
import uuid

import boto3
from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

from backend.common.config import AWS_REGION, QUESTIONS_TABLE, RESULTS_TABLE, SES_SENDER_EMAIL
from backend.common.db import get_table, utc_now_iso

logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)


def _send_result_email(student_email: str, exam_title: str, result: dict[str, Any]) -> None:
    """Send result summary via Amazon SES when SES_SENDER_EMAIL is configured."""
    if not SES_SENDER_EMAIL or not student_email:
        return
    try:
        ses = boto3.client("ses", region_name=AWS_REGION)
        subject = f"Exam Result: {exam_title} ({result['resultStatus']})"
        body_text = (
            f"Your examination '{exam_title}' has been evaluated.\n\n"
            f"Score: {result['obtainedMarks']} / {result['totalMarks']} ({result['percentage']}%)\n"
            f"Status: {result['resultStatus']}\n"
            f"Correct: {result['correctCount']}, Incorrect: {result['incorrectCount']}, "
            f"Unanswered: {result['unansweredCount']}\n"
            f"Evaluated At: {result['evaluatedAt']}\n"
        )
        ses.send_email(
            Source=SES_SENDER_EMAIL,
            Destination={"ToAddresses": [student_email]},
            Message={
                "Subject": {"Data": subject, "Charset": "UTF-8"},
                "Body": {"Text": {"Data": body_text, "Charset": "UTF-8"}},
            },
        )
    except ClientError as exc:
        logger.warning("SES email delivery skipped/failed: %s", exc)


def get_result_by_attempt(attempt_id: str) -> dict[str, Any] | None:
    resp = get_table(RESULTS_TABLE).query(
        IndexName="AttemptResultIndex",
        KeyConditionExpression=Key("attemptId").eq(attempt_id),
        Limit=1,
    )
    items = resp.get("Items", [])
    return items[0] if items else None


def evaluate_and_persist_result(
    attempt: dict[str, Any],
    exam: dict[str, Any],
    student: dict[str, Any],
) -> dict[str, Any]:
    """Evaluate MCQ answers server-side and persist Result idempotently."""
    existing = get_result_by_attempt(attempt["attemptId"])
    if existing:
        return existing

    questions = get_table(QUESTIONS_TABLE).query(
        KeyConditionExpression=Key("examId").eq(exam["examId"])
    ).get("Items", [])
    q_map = {q["questionId"]: q for q in questions}

    answers: dict[str, str] = attempt.get("answers") or {}
    question_order: list[str] = attempt.get("questionOrder") or list(q_map.keys())
    negative_marking = bool(exam.get("negativeMarking", False))

    obtained = Decimal("0")
    total_possible = Decimal("0")
    correct_count = 0
    incorrect_count = 0
    unanswered_count = 0
    breakdown: list[dict[str, Any]] = []

    for q_id in question_order:
        q = q_map.get(q_id)
        if not q:
            continue
        q_marks = Decimal(str(q.get("marks", 1)))
        q_neg = Decimal(str(q.get("negativeMarks", 0))) if negative_marking else Decimal("0")
        total_possible += q_marks

        selected = answers.get(q_id)
        correct_ans = q["correctAnswer"]

        if not selected:
            unanswered_count += 1
            awarded = Decimal("0")
            outcome = "UNANSWERED"
        elif selected == correct_ans:
            correct_count += 1
            awarded = q_marks
            obtained += awarded
            outcome = "CORRECT"
        else:
            incorrect_count += 1
            awarded = -q_neg
            obtained += awarded
            outcome = "INCORRECT"

        breakdown.append(
            {
                "questionId": q_id,
                "questionText": q.get("questionText", ""),
                "selectedOption": selected or None,
                "correctAnswer": correct_ans,
                "outcome": outcome,
                "marksAwarded": awarded,
                "explanation": q.get("explanation", ""),
            }
        )

    effective_total = total_possible if total_possible > 0 else Decimal(str(exam.get("totalMarks", 1)))
    pct = (
        (obtained / effective_total) * Decimal("100")
        if effective_total > 0
        else Decimal("0")
    ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    passing_marks = Decimal(str(exam.get("passingMarks", 0)))
    result_status = "PASS" if obtained >= passing_marks else "FAIL"

    result_id = str(uuid.uuid4())
    now = utc_now_iso()
    result_item = {
        "resultId": result_id,
        "attemptId": attempt["attemptId"],
        "examId": exam["examId"],
        "examTitle": exam.get("title", ""),
        "studentId": attempt["studentId"],
        "obtainedMarks": obtained,
        "totalMarks": effective_total,
        "percentage": pct,
        "correctCount": correct_count,
        "incorrectCount": incorrect_count,
        "unansweredCount": unanswered_count,
        "resultStatus": result_status,
        "questionBreakdown": breakdown,
        "evaluatedAt": now,
    }

    get_table(RESULTS_TABLE).put_item(
        Item=result_item,
        ConditionExpression="attribute_not_exists(resultId)",
    )
    _send_result_email(student.get("email", ""), exam.get("title", "Examination"), result_item)
    return result_item
