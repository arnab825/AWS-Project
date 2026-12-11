"""Local HTTP development server that wraps all Python AWS Lambda handlers.

Uses moto's in-memory DynamoDB/SES mock so the entire backend runs locally
without an AWS account. Intended for local development via `npm run dev`.
"""

from __future__ import annotations

import base64
import json
import os
import re
import signal
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable
from urllib.parse import parse_qs, urlparse

# Ensure project root is on sys.path
ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

os.environ.setdefault("AWS_DEFAULT_REGION", "ap-south-1")
os.environ.setdefault("AWS_REGION", "ap-south-1")
os.environ.setdefault("AWS_ACCESS_KEY_ID", "local")
os.environ.setdefault("AWS_SECRET_ACCESS_KEY", "local")
os.environ.setdefault("ENVIRONMENT", "dev")
os.environ.setdefault("USERS_TABLE", "ExamSystem-Users-dev")
os.environ.setdefault("EXAMS_TABLE", "ExamSystem-Exams-dev")
os.environ.setdefault("QUESTIONS_TABLE", "ExamSystem-Questions-dev")
os.environ.setdefault("ATTEMPTS_TABLE", "ExamSystem-Attempts-dev")
os.environ.setdefault("RESULTS_TABLE", "ExamSystem-Results-dev")
os.environ.setdefault("AUDIT_LOGS_TABLE", "ExamSystem-AuditLogs-dev")
os.environ.setdefault("FRONTEND_ORIGIN", "*")

import boto3
from moto import mock_aws

from backend.admin.handler import lambda_handler as admin_handler
from backend.analytics.handler import lambda_handler as analytics_handler
from backend.attempts.handler import lambda_handler as attempts_handler
from backend.auth.handler import lambda_handler as auth_handler
from backend.exams.handler import lambda_handler as exams_handler
from backend.questions.handler import lambda_handler as questions_handler
from backend.results.handler import lambda_handler as results_handler

HandlerFn = Callable[[dict[str, Any], Any], dict[str, Any]]

# Ordered from most specific to least specific, matching infrastructure/template.yaml
ROUTES: list[tuple[re.Pattern[str], HandlerFn]] = [
    (re.compile(r"^/users/(?:me|profile)$"), auth_handler),
    (re.compile(r"^/admin/users$"), admin_handler),
    (re.compile(r"^/admin/teachers/(?P<userId>[^/]+)/approval$"), admin_handler),
    (re.compile(r"^/admin/users/(?P<userId>[^/]+)/status$"), admin_handler),
    (re.compile(r"^/admin/audit-logs$"), admin_handler),
    (re.compile(r"^/admin/overview$"), admin_handler),
    (re.compile(r"^/exams/(?P<examId>[^/]+)/questions$"), questions_handler),
    (re.compile(r"^/questions/(?P<questionId>[^/]+)$"), questions_handler),
    (re.compile(r"^/exams/(?P<examId>[^/]+)/results$"), results_handler),
    (re.compile(r"^/exams$"), exams_handler),
    (re.compile(r"^/exams/(?P<examId>[^/]+)$"), exams_handler),
    (re.compile(r"^/attempts/start$"), attempts_handler),
    (re.compile(r"^/attempts/(?P<attemptId>[^/]+)(?:/(?:answers|submit))?$"), attempts_handler),
    (re.compile(r"^/results$"), results_handler),
    (re.compile(r"^/results/(?P<resultId>[^/]+)(?:/report)?$"), results_handler),
    (re.compile(r"^/analytics/teacher$"), analytics_handler),
    (re.compile(r"^/analytics/exams/(?P<examId>[^/]+)$"), analytics_handler),
]


def _create_local_tables() -> None:
    ddb = boto3.resource("dynamodb", region_name=os.environ["AWS_REGION"])
    ddb.create_table(
        TableName=os.environ["USERS_TABLE"],
        KeySchema=[{"AttributeName": "userId", "KeyType": "HASH"}],
        AttributeDefinitions=[
            {"AttributeName": "userId", "AttributeType": "S"},
            {"AttributeName": "role", "AttributeType": "S"},
            {"AttributeName": "createdAt", "AttributeType": "S"},
            {"AttributeName": "email", "AttributeType": "S"},
        ],
        GlobalSecondaryIndexes=[
            {
                "IndexName": "RoleStatusIndex",
                "KeySchema": [
                    {"AttributeName": "role", "KeyType": "HASH"},
                    {"AttributeName": "createdAt", "KeyType": "RANGE"},
                ],
                "Projection": {"ProjectionType": "ALL"},
            },
            {
                "IndexName": "EmailIndex",
                "KeySchema": [{"AttributeName": "email", "KeyType": "HASH"}],
                "Projection": {"ProjectionType": "ALL"},
            },
        ],
        BillingMode="PAY_PER_REQUEST",
    )
    ddb.create_table(
        TableName=os.environ["EXAMS_TABLE"],
        KeySchema=[{"AttributeName": "examId", "KeyType": "HASH"}],
        AttributeDefinitions=[
            {"AttributeName": "examId", "AttributeType": "S"},
            {"AttributeName": "teacherId", "AttributeType": "S"},
            {"AttributeName": "createdAt", "AttributeType": "S"},
            {"AttributeName": "status", "AttributeType": "S"},
            {"AttributeName": "startTime", "AttributeType": "S"},
        ],
        GlobalSecondaryIndexes=[
            {
                "IndexName": "TeacherExamsIndex",
                "KeySchema": [
                    {"AttributeName": "teacherId", "KeyType": "HASH"},
                    {"AttributeName": "createdAt", "KeyType": "RANGE"},
                ],
                "Projection": {"ProjectionType": "ALL"},
            },
            {
                "IndexName": "StatusScheduleIndex",
                "KeySchema": [
                    {"AttributeName": "status", "KeyType": "HASH"},
                    {"AttributeName": "startTime", "KeyType": "RANGE"},
                ],
                "Projection": {"ProjectionType": "ALL"},
            },
        ],
        BillingMode="PAY_PER_REQUEST",
    )
    ddb.create_table(
        TableName=os.environ["QUESTIONS_TABLE"],
        KeySchema=[
            {"AttributeName": "examId", "KeyType": "HASH"},
            {"AttributeName": "questionId", "KeyType": "RANGE"},
        ],
        AttributeDefinitions=[
            {"AttributeName": "examId", "AttributeType": "S"},
            {"AttributeName": "questionId", "AttributeType": "S"},
        ],
        BillingMode="PAY_PER_REQUEST",
    )
    ddb.create_table(
        TableName=os.environ["ATTEMPTS_TABLE"],
        KeySchema=[{"AttributeName": "attemptId", "KeyType": "HASH"}],
        AttributeDefinitions=[
            {"AttributeName": "attemptId", "AttributeType": "S"},
            {"AttributeName": "studentId", "AttributeType": "S"},
            {"AttributeName": "examId", "AttributeType": "S"},
            {"AttributeName": "startedAt", "AttributeType": "S"},
        ],
        GlobalSecondaryIndexes=[
            {
                "IndexName": "StudentAttemptsIndex",
                "KeySchema": [
                    {"AttributeName": "studentId", "KeyType": "HASH"},
                    {"AttributeName": "startedAt", "KeyType": "RANGE"},
                ],
                "Projection": {"ProjectionType": "ALL"},
            },
            {
                "IndexName": "ExamAttemptsIndex",
                "KeySchema": [
                    {"AttributeName": "examId", "KeyType": "HASH"},
                    {"AttributeName": "startedAt", "KeyType": "RANGE"},
                ],
                "Projection": {"ProjectionType": "ALL"},
            },
        ],
        BillingMode="PAY_PER_REQUEST",
    )
    ddb.create_table(
        TableName=os.environ["RESULTS_TABLE"],
        KeySchema=[{"AttributeName": "resultId", "KeyType": "HASH"}],
        AttributeDefinitions=[
            {"AttributeName": "resultId", "AttributeType": "S"},
            {"AttributeName": "attemptId", "AttributeType": "S"},
            {"AttributeName": "studentId", "AttributeType": "S"},
            {"AttributeName": "evaluatedAt", "AttributeType": "S"},
            {"AttributeName": "examId", "AttributeType": "S"},
            {"AttributeName": "obtainedMarks", "AttributeType": "N"},
        ],
        GlobalSecondaryIndexes=[
            {
                "IndexName": "AttemptResultIndex",
                "KeySchema": [{"AttributeName": "attemptId", "KeyType": "HASH"}],
                "Projection": {"ProjectionType": "ALL"},
            },
            {
                "IndexName": "StudentResultsIndex",
                "KeySchema": [
                    {"AttributeName": "studentId", "KeyType": "HASH"},
                    {"AttributeName": "evaluatedAt", "KeyType": "RANGE"},
                ],
                "Projection": {"ProjectionType": "ALL"},
            },
            {
                "IndexName": "ExamResultsIndex",
                "KeySchema": [
                    {"AttributeName": "examId", "KeyType": "HASH"},
                    {"AttributeName": "obtainedMarks", "KeyType": "RANGE"},
                ],
                "Projection": {"ProjectionType": "ALL"},
            },
        ],
        BillingMode="PAY_PER_REQUEST",
    )
    ddb.create_table(
        TableName=os.environ["AUDIT_LOGS_TABLE"],
        KeySchema=[
            {"AttributeName": "entityType", "KeyType": "HASH"},
            {"AttributeName": "timestampLogId", "KeyType": "RANGE"},
        ],
        AttributeDefinitions=[
            {"AttributeName": "entityType", "AttributeType": "S"},
            {"AttributeName": "timestampLogId", "AttributeType": "S"},
        ],
        BillingMode="PAY_PER_REQUEST",
    )


def _decode_claims(headers: Any) -> dict[str, Any]:
    auth_header = headers.get("Authorization") or ""
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        parts = token.split(".")
        if len(parts) == 3:
            try:
                padded = parts[1] + "=" * (-len(parts[1]) % 4)
                payload = json.loads(base64.urlsafe_b64decode(padded))
                if isinstance(payload, dict) and payload.get("sub"):
                    return payload
            except Exception:
                pass

    local_sub = headers.get("X-Local-Sub")
    if local_sub:
        return {"sub": local_sub}
    return {}


def _match_route(path: str) -> tuple[HandlerFn | None, dict[str, str]]:
    for pattern, handler in ROUTES:
        match = pattern.match(path)
        if match:
            return handler, {k: v for k, v in match.groupdict().items() if v is not None}
    return None, {}


class LambdaProxyHandler(BaseHTTPRequestHandler):
    """Translates HTTP requests into API Gateway Lambda Proxy events."""

    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        print(f"[backend] {self.address_string()} - {format % args}", flush=True)

    def _send_json(self, status_code: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type,Authorization,X-Local-Sub")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS")
        self.end_headers()
        self.wfile.write(body)

    def _handle_request(self, method: str) -> None:
        parsed = urlparse(self.path)
        clean_path = parsed.path.rstrip("/") or "/"

        if method == "OPTIONS":
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "Content-Type,Authorization,X-Local-Sub")
            self.send_header("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return

        if clean_path == "/health" and method == "GET":
            self._send_json(200, {"status": "ok", "service": "exampulse-backend"})
            return

        handler, path_params = _match_route(clean_path)
        if handler is None:
            self._send_json(404, {"success": False, "error": {"code": "NOT_FOUND", "message": "Route not found."}})
            return

        content_length = int(self.headers.get("Content-Length") or 0)
        raw_body = self.rfile.read(content_length).decode("utf-8") if content_length > 0 else None

        raw_qs = parse_qs(parsed.query, keep_blank_values=True)
        query_params = {k: v[-1] for k, v in raw_qs.items()} if raw_qs else None

        claims = _decode_claims(self.headers)
        event: dict[str, Any] = {
            "httpMethod": method,
            "path": clean_path,
            "pathParameters": path_params or None,
            "queryStringParameters": query_params,
            "headers": dict(self.headers.items()),
            "body": raw_body,
            "requestContext": {
                "authorizer": {"claims": claims} if claims else {},
                "identity": {"sourceIp": self.client_address[0]},
            },
        }

        result = handler(event, None)
        status_code = int(result.get("statusCode", 200))
        resp_body = (result.get("body") or "").encode("utf-8")
        resp_headers = result.get("headers") or {}

        self.send_response(status_code)
        for key, value in resp_headers.items():
            if key.lower() != "content-length":
                self.send_header(key, str(value))
        self.send_header("Content-Length", str(len(resp_body)))
        self.end_headers()
        self.wfile.write(resp_body)

    def do_GET(self) -> None:
        self._handle_request("GET")

    def do_POST(self) -> None:
        self._handle_request("POST")

    def do_PUT(self) -> None:
        self._handle_request("PUT")

    def do_DELETE(self) -> None:
        self._handle_request("DELETE")

    def do_OPTIONS(self) -> None:
        self._handle_request("OPTIONS")


def main() -> None:
    host = os.environ.get("BACKEND_HOST", "127.0.0.1")
    port = int(os.environ.get("BACKEND_PORT", "5000"))

    with mock_aws():
        _create_local_tables()
        server = ThreadingHTTPServer((host, port), LambdaProxyHandler)

        def _shutdown(_signum: int, _frame: Any) -> None:
            server.shutdown()

        signal.signal(signal.SIGINT, _shutdown)
        signal.signal(signal.SIGTERM, _shutdown)

        display_host = "localhost" if host == "127.0.0.1" else host
        print(f"[backend] Python Lambda API server ready at http://{display_host}:{port}", flush=True)
        try:
            server.serve_forever()
        finally:
            server.server_close()


if __name__ == "__main__":
    main()
