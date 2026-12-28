"""Tests for the SentinelAI Python Backend HTTP API."""

from __future__ import annotations

import json
import threading
import urllib.error
import urllib.request

import pytest

from backend.api import create_server
from backend.tools.execution_service import reset_executed_actions


@pytest.fixture(autouse=True)
def reset_ledger() -> None:
    reset_executed_actions()


@pytest.fixture
def api_base_url():
    server = create_server(host="127.0.0.1", port=0)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        server.shutdown()
        server.server_close()


def _request(url: str, method: str = "GET", body: dict | None = None) -> tuple[int, dict]:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"} if body is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read().decode("utf-8"))


def test_health_endpoint(api_base_url: str) -> None:
    status, body = _request(f"{api_base_url}/health")
    assert status == 200
    assert body["status"] == "ok"
    assert "read_file" in body["tools"]


def test_execute_approved_action(api_base_url: str) -> None:
    status, body = _request(
        f"{api_base_url}/api/backend/execute",
        method="POST",
        body={
            "action_id": "act-api-001",
            "user_id": "user-1",
            "agent_id": "analyst",
            "tool_name": "read_file",
            "parameters": {"filename": "q4_report.txt"},
            "decision": "APPROVE",
        },
    )
    assert status == 200
    assert body["success"] is True
    assert body["status"] == "executed"
    assert body["engine"] == "python-controlled-executor"
    assert "q4_report.txt" in body["data"]["data"]


def test_execute_rejected_action_is_blocked(api_base_url: str) -> None:
    status, body = _request(
        f"{api_base_url}/api/backend/execute",
        method="POST",
        body={
            "action_id": "act-api-002",
            "user_id": "user-1",
            "agent_id": "viewer",
            "tool_name": "send_email",
            "parameters": {"recipient": "a@b.com", "content": "hi"},
            "decision": "REJECT",
        },
    )
    assert status == 403
    assert body["success"] is False
    assert body["status"] == "blocked"
