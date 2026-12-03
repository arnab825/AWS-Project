"""Input parsing and validation helpers."""

import json
import re
from typing import Any

from backend.common.responses import BadRequestError


_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def parse_json_body(event: dict[str, Any]) -> dict[str, Any]:
    raw_body = event.get("body")
    if raw_body is None or raw_body == "":
        return {}
    if isinstance(raw_body, dict):
        return raw_body
    try:
        parsed = json.loads(raw_body)
    except (json.JSONDecodeError, TypeError) as exc:
        raise BadRequestError("Request body must be valid JSON.") from exc
    if not isinstance(parsed, dict):
        raise BadRequestError("Request body must be a JSON object.")
    return parsed


def require_non_empty_str(value: Any, field_name: str, max_len: int = 500) -> str:
    if not isinstance(value, str) or not value.strip():
        raise BadRequestError(f"'{field_name}' must be a non-empty string.")
    cleaned = value.strip()
    if len(cleaned) > max_len:
        raise BadRequestError(f"'{field_name}' exceeds maximum length of {max_len}.")
    return cleaned


def validate_email(email: Any) -> str:
    cleaned = require_non_empty_str(email, "email", max_len=254).lower()
    if not _EMAIL_RE.match(cleaned):
        raise BadRequestError("Invalid email address format.")
    return cleaned
