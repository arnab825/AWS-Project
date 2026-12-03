"""Cognito JWT claim extraction and backend RBAC enforcement."""

from typing import Any, Iterable

from backend.common.config import USERS_TABLE
from backend.common.db import get_table
from backend.common.responses import ForbiddenError, UnauthorizedError


VALID_ROLES = {"ADMIN", "TEACHER", "STUDENT"}
ACTIVE_STATUS = "ACTIVE"


def get_jwt_claims(event: dict[str, Any]) -> dict[str, Any]:
    """Extract verified Cognito authorizer claims from API Gateway event."""
    request_context = event.get("requestContext") or {}
    authorizer = request_context.get("authorizer") or {}

    # REST API Cognito Authorizer puts claims under authorizer.claims
    claims = authorizer.get("claims")
    if not claims and isinstance(authorizer.get("jwt"), dict):
        claims = authorizer["jwt"].get("claims")

    if not claims or not claims.get("sub"):
        raise UnauthorizedError("Missing or invalid authentication claims.")
    return claims


def get_authenticated_user(event: dict[str, Any]) -> dict[str, Any]:
    """Fetch caller record from DynamoDB Users table using verified Cognito sub."""
    claims = get_jwt_claims(event)
    user_id = claims["sub"]

    users_table = get_table(USERS_TABLE)
    resp = users_table.get_item(Key={"userId": user_id})
    user = resp.get("Item")
    if not user:
        raise UnauthorizedError("User profile not found. Complete account setup.")
    return user


def require_role(
    user: dict[str, Any],
    allowed_roles: Iterable[str],
    require_active: bool = True,
) -> dict[str, Any]:
    """Verify user role and account status from DynamoDB (never trust client role)."""
    role = user.get("role")
    status = user.get("status")

    if role not in set(allowed_roles):
        raise ForbiddenError("You do not have permission to perform this action.")

    if require_active and status != ACTIVE_STATUS:
        if role == "TEACHER" and status == "PENDING_APPROVAL":
            raise ForbiddenError(
                "Teacher account is pending administrator approval.",
                code="TEACHER_PENDING_APPROVAL",
            )
        raise ForbiddenError(
            f"Account is not active (status: {status}).",
            code="ACCOUNT_INACTIVE",
        )
    return user


def get_source_ip(event: dict[str, Any]) -> str:
    return (
        ((event.get("requestContext") or {}).get("identity") or {}).get("sourceIp")
        or ""
    )
