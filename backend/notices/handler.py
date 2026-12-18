"""Lambda handlers for notices/announcements (Teacher/Admin publish, all roles read)."""

import logging
from typing import Any
import uuid

import boto3

from backend.common.auth_utils import get_authenticated_user, require_role
from backend.common.config import AVATARS_BUCKET, AWS_REGION, NOTICES_TABLE
from backend.common.db import get_table, utc_now_iso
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


def list_notices(event: dict[str, Any]) -> dict[str, Any]:
    """GET /notices - List all notices sorted newest first."""
    get_authenticated_user(event)
    items = get_table(NOTICES_TABLE).scan().get("Items", [])
    items.sort(key=lambda n: n.get("createdAt", ""), reverse=True)
    return success_response(data={"notices": items})


def get_notice_upload_url(event: dict[str, Any]) -> dict[str, Any]:
    """POST /notices/upload-url - Generate a presigned S3 PUT URL for a PDF notice."""
    require_role(get_authenticated_user(event), ["TEACHER", "ADMIN"])
    if not AVATARS_BUCKET:
        raise BadRequestError("Storage bucket is not configured.")

    key = f"notices/{uuid.uuid4()}.pdf"
    s3_client = boto3.client(
        "s3",
        region_name=AWS_REGION,
        endpoint_url=f"https://s3.{AWS_REGION}.amazonaws.com",
    )
    upload_url = s3_client.generate_presigned_url(
        "put_object",
        Params={"Bucket": AVATARS_BUCKET, "Key": key, "ContentType": "application/pdf"},
        ExpiresIn=300,
    )
    pdf_url = f"https://{AVATARS_BUCKET}.s3.{AWS_REGION}.amazonaws.com/{key}"
    return success_response(data={"uploadUrl": upload_url, "pdfUrl": pdf_url})


def create_notice(event: dict[str, Any]) -> dict[str, Any]:
    """POST /notices - Publish a new notice."""
    caller = require_role(get_authenticated_user(event), ["TEACHER", "ADMIN"])
    body = parse_json_body(event)

    title = require_non_empty_str(body.get("title"), "title", max_len=200)
    message = (body.get("message") or "").strip()[:4000]
    pdf_url = (body.get("pdfUrl") or "").strip()[:1024]
    if not message and not pdf_url:
        raise BadRequestError("Provide a notice message or attach a PDF.")

    notice_id = str(uuid.uuid4())
    now = utc_now_iso()
    item = {
        "noticeId": notice_id,
        "title": title,
        "message": message,
        "pdfUrl": pdf_url,
        "authorId": caller["userId"],
        "authorName": caller.get("fullName") or caller.get("email") or "Faculty",
        "authorRole": caller["role"],
        "createdAt": now,
    }
    get_table(NOTICES_TABLE).put_item(Item=item)
    return success_response(data=item, message="Notice published.", status_code=201)


def delete_notice(event: dict[str, Any]) -> dict[str, Any]:
    """DELETE /notices/{noticeId} - Delete a notice (author or Admin)."""
    caller = require_role(get_authenticated_user(event), ["TEACHER", "ADMIN"])
    path_params = event.get("pathParameters") or {}
    notice_id = path_params.get("noticeId") or (event.get("path") or "").rstrip("/").split("/")[-1]
    if not notice_id:
        raise BadRequestError("Missing noticeId.")

    table = get_table(NOTICES_TABLE)
    item = table.get_item(Key={"noticeId": notice_id}).get("Item")
    if not item:
        raise NotFoundError("Notice not found.")
    if caller["role"] != "ADMIN" and item.get("authorId") != caller["userId"]:
        raise ForbiddenError("You can only delete notices you published.")

    table.delete_item(Key={"noticeId": notice_id})
    return success_response(data={"noticeId": notice_id}, message="Notice deleted.")


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """API Gateway proxy handler for /notices/* endpoints."""
    try:
        method = (event.get("httpMethod") or "").upper()
        path = event.get("path") or ""

        if method == "OPTIONS":
            return success_response(data={})
        if method == "GET" and path.endswith("/notices"):
            return list_notices(event)
        if method == "POST" and path.endswith("/notices/upload-url"):
            return get_notice_upload_url(event)
        if method == "POST" and path.endswith("/notices"):
            return create_notice(event)
        if method == "DELETE" and "/notices/" in path:
            return delete_notice(event)

        raise NotFoundError(f"Route {method} {path} not found.")
    except Exception as exc:
        logger.exception("Notices handler error")
        return handle_exception(exc)
