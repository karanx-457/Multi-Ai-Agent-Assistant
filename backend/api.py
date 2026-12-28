"""HTTP API server exposing the SentinelAI Controlled Execution Engine."""

from __future__ import annotations

import json
import os
import uuid
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from backend.exceptions import SentinelSecurityError
from backend.tools.action_registry import list_tools
from backend.tools.execution_service import (
    AgentAction,
    SecurityDecision,
    create_approval,
    execute_action,
)


def _map_decision(raw: str | None) -> SecurityDecision:
    value = (raw or "APPROVE").strip().upper()
    if value in ("ALLOW", "APPROVE"):
        return SecurityDecision.APPROVE
    if value == "MODIFY":
        return SecurityDecision.MODIFY
    if value == "ESCALATE":
        return SecurityDecision.ESCALATE
    if value == "REJECT":
        return SecurityDecision.REJECT
    return SecurityDecision.APPROVE


def process_execute_payload(payload: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    """Validate and execute a controlled action payload via execution_service."""
    action_id = str(payload.get("action_id") or uuid.uuid4())
    user_id = str(payload.get("user_id") or "anonymous")
    agent_id = str(payload.get("agent_id") or "verigate-orchestrator")
    tool_name = str(payload.get("tool_name") or "")
    parameters = payload.get("parameters") or {}
    resource = str(payload.get("resource") or "default")
    purpose = str(payload.get("purpose") or "Executed via VeriGate API")
    risk_level = str(payload.get("risk_level") or "low")
    approved_by = str(payload.get("approved_by") or "verigate_gateway")
    ttl_seconds = float(payload.get("ttl_seconds") or 300.0)

    if not tool_name:
        return HTTPStatus.BAD_REQUEST, {
            "success": False,
            "error_type": "InvalidRequest",
            "error_message": "Missing required field 'tool_name'.",
        }
    if not isinstance(parameters, dict):
        return HTTPStatus.BAD_REQUEST, {
            "success": False,
            "error_type": "InvalidRequest",
            "error_message": "'parameters' must be a JSON object.",
        }

    action = AgentAction(
        action_id=action_id,
        user_id=user_id,
        agent_id=agent_id,
        tool_name=tool_name,
        parameters=parameters,
        resource=resource,
        purpose=purpose,
        risk_level=risk_level,
    )

    decision = _map_decision(payload.get("decision"))
    approval = create_approval(
        action,
        decision=decision,
        approved_by=approved_by,
        ttl_seconds=ttl_seconds,
    )

    try:
        result = execute_action(action, approval)
    except SentinelSecurityError as exc:
        return HTTPStatus.FORBIDDEN, {
            "success": False,
            "status": "blocked",
            "action_id": action_id,
            "tool_name": tool_name,
            "error_type": type(exc).__name__,
            "error_message": str(exc),
        }

    return HTTPStatus.OK, {
        "success": result.success,
        "status": result.status,
        "action_id": result.action_id,
        "tool_name": result.tool_name,
        "data": result.data,
        "executed_at": result.executed_at,
        "fingerprint": approval.action_fingerprint,
        "engine": "python-controlled-executor",
    }


class BackendRequestHandler(BaseHTTPRequestHandler):
    """Thread-safe HTTP handler for the Python Controlled Execution Engine."""

    protocol_version = "HTTP/1.1"

    def _send_json(self, status_code: int, body: dict[str, Any]) -> None:
        encoded = json.dumps(body).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(encoded)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._send_json(HTTPStatus.OK, {"ok": True})

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/health":
            self._send_json(
                HTTPStatus.OK,
                {
                    "status": "ok",
                    "service": "sentinel-execution-backend",
                    "tools": list_tools(),
                },
            )
            return

        if self.path == "/api/backend/tools":
            self._send_json(HTTPStatus.OK, {"tools": list_tools()})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found."})

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/api/backend/execute":
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found."})
            return

        content_length = int(self.headers.get("Content-Length", "0"))
        if content_length <= 0 or content_length > 1_048_576:
            self._send_json(
                HTTPStatus.BAD_REQUEST,
                {
                    "success": False,
                    "error_type": "InvalidRequest",
                    "error_message": "Invalid or missing JSON body.",
                },
            )
            return

        raw_body = self.rfile.read(content_length)
        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except json.JSONDecodeError as exc:
            self._send_json(
                HTTPStatus.BAD_REQUEST,
                {
                    "success": False,
                    "error_type": "InvalidJSON",
                    "error_message": f"Malformed JSON payload: {exc}",
                },
            )
            return

        if not isinstance(payload, dict):
            self._send_json(
                HTTPStatus.BAD_REQUEST,
                {
                    "success": False,
                    "error_type": "InvalidRequest",
                    "error_message": "Request body must be a JSON object.",
                },
            )
            return

        status_code, response_body = process_execute_payload(payload)
        self._send_json(status_code, response_body)

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        # Keep test/server stdout clean; override if verbose logging is desired.
        if os.getenv("BACKEND_VERBOSE") == "1":
            super().log_message(format, *args)


def create_server(host: str = "127.0.0.1", port: int = 8000) -> ThreadingHTTPServer:
    return ThreadingHTTPServer((host, port), BackendRequestHandler)


def main() -> None:
    host = os.getenv("BACKEND_HOST", "127.0.0.1")
    port = int(os.getenv("BACKEND_PORT", "8000"))
    server = create_server(host=host, port=port)
    print(f"SentinelAI Python Backend listening on http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
