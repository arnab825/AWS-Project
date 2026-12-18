"""Lambda handlers for user profile management and Cognito PostConfirmation."""

import logging
from typing import Any

import boto3
from botocore.exceptions import ClientError

from backend.common.auth_utils import get_authenticated_user, get_source_ip
from backend.common.config import AVATARS_BUCKET, AWS_REGION, USERS_TABLE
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

_SELF_REGISTER_ROLES = {"STUDENT", "TEACHER"}


def get_my_profile(event: dict[str, Any]) -> dict[str, Any]:
    """GET /users/me - Return the authenticated user's profile."""
    user = get_authenticated_user(event)
    return success_response(data=user)


def update_my_profile(event: dict[str, Any]) -> dict[str, Any]:
    """PUT /users/profile - Update allowed profile fields (fullName, department)."""
    user = get_authenticated_user(event)
    body = parse_json_body(event)

    if "role" in body or "status" in body or "userId" in body:
        raise ForbiddenError("Role, status, and userId cannot be modified via profile update.")

    updates: dict[str, Any] = {}
    if "fullName" in body:
        updates["fullName"] = require_non_empty_str(body["fullName"], "fullName", max_len=120)
    if "department" in body:
        dept = body["department"]
        if dept is not None and not isinstance(dept, str):
            raise BadRequestError("'department' must be a string.")
        updates["department"] = (dept or "").strip()[:120]
    if "avatarUrl" in body:
        avatar_url = body["avatarUrl"]
        if avatar_url is not None and not isinstance(avatar_url, str):
            raise BadRequestError("'avatarUrl' must be a string.")
        updates["avatarUrl"] = (avatar_url or "").strip()[:1024]

    if not updates:
        raise BadRequestError("No valid profile fields provided for update.")

    now = utc_now_iso()
    updates["updatedAt"] = now

    expr_parts = []
    expr_values: dict[str, Any] = {}
    for idx, (key, val) in enumerate(updates.items()):
        placeholder = f":v{idx}"
        expr_parts.append(f"{key} = {placeholder}")
        expr_values[placeholder] = val

    users_table = get_table(USERS_TABLE)
    resp = users_table.update_item(
        Key={"userId": user["userId"]},
        UpdateExpression="SET " + ", ".join(expr_parts),
        ExpressionAttributeValues=expr_values,
        ConditionExpression="attribute_exists(userId)",
        ReturnValues="ALL_NEW",
    )

    write_audit_log(
        entity_type="USER",
        actor_id=user["userId"],
        actor_role=user["role"],
        action="PROFILE_UPDATED",
        target_id=user["userId"],
        details={"fields": [k for k in updates if k != "updatedAt"]},
        ip_address=get_source_ip(event),
    )
    return success_response(data=resp.get("Attributes"), message="Profile updated successfully.")


_ALLOWED_AVATAR_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}


def get_avatar_upload_url(event: dict[str, Any]) -> dict[str, Any]:
    """POST /users/avatar-upload-url - Generate a presigned S3 PUT URL for profile avatar."""
    user = get_authenticated_user(event)
    if not AVATARS_BUCKET:
        raise BadRequestError("Avatar storage bucket is not configured.")

    body = parse_json_body(event)
    content_type = (body.get("contentType") or "").strip().lower()
    if content_type not in _ALLOWED_AVATAR_TYPES:
        raise BadRequestError("Unsupported image type. Use JPEG, PNG, or WebP.")

    ext = _ALLOWED_AVATAR_TYPES[content_type]
    key = f"avatars/{user['userId']}/profile.{ext}"
    s3_client = boto3.client(
        "s3",
        region_name=AWS_REGION,
        endpoint_url=f"https://s3.{AWS_REGION}.amazonaws.com",
    )
    upload_url = s3_client.generate_presigned_url(
        "put_object",
        Params={"Bucket": AVATARS_BUCKET, "Key": key, "ContentType": content_type},
        ExpiresIn=300,
    )
    avatar_url = f"https://{AVATARS_BUCKET}.s3.{AWS_REGION}.amazonaws.com/{key}"
    return success_response(data={"uploadUrl": upload_url, "avatarUrl": avatar_url})


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """API Gateway proxy handler for /users/* endpoints."""
    try:
        method = (event.get("httpMethod") or "").upper()
        path = event.get("path") or ""

        if method == "OPTIONS":
            return success_response(data={})
        if method == "GET" and path.endswith("/users/me"):
            return get_my_profile(event)
        if method == "PUT" and path.endswith("/users/profile"):
            return update_my_profile(event)
        if method == "POST" and path.endswith("/users/avatar-upload-url"):
            return get_avatar_upload_url(event)

        raise NotFoundError(f"Route {method} {path} not found.")
    except Exception as exc:
        logger.exception("Auth handler error")
        return handle_exception(exc)


def post_confirmation_trigger(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """Cognito PostConfirmation Lambda trigger to provision Users table record."""
    attrs = ((event.get("request") or {}).get("userAttributes")) or {}
    user_id = attrs.get("sub") or event.get("userName")
    email = (attrs.get("email") or "").strip().lower()
    full_name = (attrs.get("name") or email.split("@")[0] or "User").strip()
    requested_role = (attrs.get("custom:requestedRole") or "STUDENT").strip().upper()

    # Never allow self-registration as ADMIN; coerce unknown roles to STUDENT.
    role = requested_role if requested_role in _SELF_REGISTER_ROLES else "STUDENT"
    # Admin approval temporarily bypassed for testing:
    # status = "ACTIVE" if role == "STUDENT" else "PENDING_APPROVAL"
    status = "ACTIVE"
    now = utc_now_iso()

    users_table = get_table(USERS_TABLE)
    try:
        users_table.put_item(
            Item={
                "userId": user_id,
                "fullName": full_name,
                "email": email,
                "role": role,
                "status": status,
                "department": "",
                "createdAt": now,
                "updatedAt": now,
            },
            ConditionExpression="attribute_not_exists(userId)",
        )
        write_audit_log(
            entity_type="USER",
            actor_id=user_id,
            actor_role=role,
            action="USER_REGISTERED",
            target_id=user_id,
            details={"email": email, "status": status},
        )
    except ClientError as exc:
        if exc.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise

    user_pool_id = event.get("userPoolId")
    username = event.get("userName")
    if user_pool_id and username:
        group_name = "Teacher" if role == "TEACHER" else "Student"
        try:
            cognito = boto3.client("cognito-idp", region_name=AWS_REGION)
            cognito.admin_add_user_to_group(
                UserPoolId=user_pool_id,
                Username=username,
                GroupName=group_name,
            )
        except ClientError:
            logger.warning("Failed to add user %s to Cognito group %s", username, group_name)

    return event
