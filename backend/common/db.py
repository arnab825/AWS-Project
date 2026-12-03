"""DynamoDB resource helpers and audit logging."""

from datetime import datetime, timezone
from typing import Any, Optional
import uuid

import boto3

from backend.common.config import AUDIT_LOGS_TABLE, AWS_REGION


def get_dynamodb_resource():
    return boto3.resource("dynamodb", region_name=AWS_REGION)


def get_table(table_name: str):
    return get_dynamodb_resource().Table(table_name)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def write_audit_log(
    entity_type: str,
    actor_id: str,
    actor_role: str,
    action: str,
    target_id: str,
    details: Optional[dict[str, Any]] = None,
    ip_address: str = "",
) -> None:
    """Persist an immutable audit log entry in AuditLogs."""
    now = utc_now_iso()
    log_id = str(uuid.uuid4())
    table = get_table(AUDIT_LOGS_TABLE)
    table.put_item(
        Item={
            "entityType": entity_type,
            "timestampLogId": f"{now}#{log_id}",
            "actorId": actor_id,
            "actorRole": actor_role,
            "action": action,
            "targetId": target_id,
            "details": details or {},
            "ipAddress": ip_address,
            "createdAt": now,
        }
    )
