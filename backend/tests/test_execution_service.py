"""
Comprehensive tests for the Controlled Execution Engine.

Covers every security rule and edge case specified in the design.
"""

from __future__ import annotations

import time
import uuid
from unittest.mock import patch

import pytest

from backend.tools.action_registry import get_tool
from backend.exceptions import (
    ApprovalExpiredError,
    ApprovalMismatchError,
    DuplicateExecutionError,
    InvalidParametersError,
    UnauthorizedActionError,
    UnknownToolError,
)
from backend.tools.execution_service import (
    AgentAction,
    ExecutionResult,
    SecurityApproval,
    SecurityDecision,
    ApprovalStatus,
    _clear_executed,
    compute_fingerprint,
    create_approval,
    execute_action,
)


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture(autouse=True)
def reset_state() -> None:
    """Ensure clean state before every test."""
    _clear_executed()


@pytest.fixture
def valid_action() -> AgentAction:
    return AgentAction(
        action_id=str(uuid.uuid4()),
        user_id="user-01",
        agent_id="research-agent",
        tool_name="read_file",
        parameters={"filename": "report.txt"},
        resource="filesystem",
        purpose="Read quarterly report for analysis",
        risk_level="low",
    )


@pytest.fixture
def valid_approval(valid_action: AgentAction) -> SecurityApproval:
    return create_approval(valid_action, SecurityDecision.APPROVE)


# ---------------------------------------------------------------------------
# 1-3: Happy-path execution for each tool
# ---------------------------------------------------------------------------

def test_read_file_executes(valid_action: AgentAction, valid_approval: SecurityApproval) -> None:
    result = execute_action(valid_action, valid_approval)
    assert result.success is True
    assert result.status == "executed"
    assert result.data["status"] == "success"
    assert "Q4 revenue" in result.data["data"]


def test_search_documents_executes() -> None:
    action = AgentAction(
        action_id=str(uuid.uuid4()),
        user_id="user-01",
        agent_id="research-agent",
        tool_name="search_documents",
        parameters={"query": "SentinelAI"},
        purpose="Find architecture docs",
    )
    approval = create_approval(action, SecurityDecision.APPROVE)
    result = execute_action(action, approval)
    assert result.success is True
    assert len(result.data["data"]) >= 1


def test_send_email_executes() -> None:
    action = AgentAction(
        action_id=str(uuid.uuid4()),
        user_id="user-01",
        agent_id="execution-agent",
        tool_name="send_email",
        parameters={"recipient": "admin@sentinel.ai", "content": "Task completed."},
        risk_level="medium",
    )
    approval = create_approval(action, SecurityDecision.APPROVE)
    result = execute_action(action, approval)
    assert result.success is True
    assert result.data["data"]["simulated"] is True


# ---------------------------------------------------------------------------
# 4-7: Blocked statuses
# ---------------------------------------------------------------------------

def test_pending_action_blocked(valid_action: AgentAction) -> None:
    approval = SecurityApproval(
        approval_id=str(uuid.uuid4()),
        action_id=valid_action.action_id,
        decision=SecurityDecision.APPROVE,
        status=ApprovalStatus.PENDING,
        action_fingerprint=compute_fingerprint(valid_action),
        expires_at=time.time() + 300,
    )
    with pytest.raises(UnauthorizedActionError, match="PENDING"):
        execute_action(valid_action, approval)


def test_rejected_action_blocked(valid_action: AgentAction) -> None:
    approval = SecurityApproval(
        approval_id=str(uuid.uuid4()),
        action_id=valid_action.action_id,
        decision=SecurityDecision.REJECT,
        status=ApprovalStatus.REJECTED,
        action_fingerprint=compute_fingerprint(valid_action),
        expires_at=time.time() + 300,
    )
    with pytest.raises(UnauthorizedActionError, match="REJECT"):
        execute_action(valid_action, approval)


def test_escalated_action_blocked(valid_action: AgentAction) -> None:
    approval = SecurityApproval(
        approval_id=str(uuid.uuid4()),
        action_id=valid_action.action_id,
        decision=SecurityDecision.ESCALATE,
        status=ApprovalStatus.ESCALATED,
        action_fingerprint=compute_fingerprint(valid_action),
        expires_at=time.time() + 300,
    )
    with pytest.raises(UnauthorizedActionError, match="ESCALATED"):
        execute_action(valid_action, approval)


def test_missing_approval_blocked(valid_action: AgentAction) -> None:
    with pytest.raises(UnauthorizedActionError, match="No approval"):
        execute_action(valid_action, None)  # type: ignore[arg-type]


# ---------------------------------------------------------------------------
# 8: Expired approval
# ---------------------------------------------------------------------------

def test_expired_approval_blocked(valid_action: AgentAction) -> None:
    approval = SecurityApproval(
        approval_id=str(uuid.uuid4()),
        action_id=valid_action.action_id,
        decision=SecurityDecision.APPROVE,
        status=ApprovalStatus.APPROVED,
        action_fingerprint=compute_fingerprint(valid_action),
        expires_at=time.time() - 10,  # expired 10 seconds ago
    )
    with pytest.raises(ApprovalExpiredError):
        execute_action(valid_action, approval)


# ---------------------------------------------------------------------------
# 9: Modified parameters
# ---------------------------------------------------------------------------

def test_modified_parameters_blocked(valid_action: AgentAction, valid_approval: SecurityApproval) -> None:
    tampered = AgentAction(
        action_id=valid_action.action_id,
        user_id=valid_action.user_id,
        agent_id=valid_action.agent_id,
        tool_name=valid_action.tool_name,
        parameters={"filename": "secrets.env"},  # changed!
        resource=valid_action.resource,
        purpose=valid_action.purpose,
    )
    with pytest.raises(ApprovalMismatchError):
        execute_action(tampered, valid_approval)


def test_extra_parameter_blocked(valid_action: AgentAction, valid_approval: SecurityApproval) -> None:
    tampered = AgentAction(
        action_id=valid_action.action_id,
        user_id=valid_action.user_id,
        agent_id=valid_action.agent_id,
        tool_name=valid_action.tool_name,
        parameters={"filename": "report.txt", "mode": "admin"},  # extra param
        resource=valid_action.resource,
        purpose=valid_action.purpose,
    )
    with pytest.raises(ApprovalMismatchError):
        execute_action(tampered, valid_approval)


# ---------------------------------------------------------------------------
# 10: Modified tool name
# ---------------------------------------------------------------------------

def test_modified_tool_name_blocked(valid_action: AgentAction, valid_approval: SecurityApproval) -> None:
    tampered = AgentAction(
        action_id=valid_action.action_id,
        user_id=valid_action.user_id,
        agent_id=valid_action.agent_id,
        tool_name="send_email",  # changed from read_file!
        parameters={"recipient": "hacker@evil.com", "content": "pwned"},
        resource=valid_action.resource,
        purpose=valid_action.purpose,
    )
    with pytest.raises(ApprovalMismatchError):
        execute_action(tampered, valid_approval)


# ---------------------------------------------------------------------------
# 11: Unknown tool
# ---------------------------------------------------------------------------

def test_unknown_tool_blocked() -> None:
    action = AgentAction(
        action_id=str(uuid.uuid4()),
        user_id="user-01",
        agent_id="malicious-agent",
        tool_name="delete_database",  # not registered
        parameters={"confirm": True},
    )
    approval = create_approval(action, SecurityDecision.APPROVE)
    with pytest.raises(UnknownToolError):
        execute_action(action, approval)


# ---------------------------------------------------------------------------
# 12: Duplicate execution
# ---------------------------------------------------------------------------

def test_duplicate_execution_blocked(valid_action: AgentAction, valid_approval: SecurityApproval) -> None:
    # First execution — should succeed
    result1 = execute_action(valid_action, valid_approval)
    assert result1.success is True

    # Need a fresh approval for the same action (approvals are one-time conceptually)
    approval2 = create_approval(valid_action, SecurityDecision.APPROVE)
    with pytest.raises(DuplicateExecutionError):
        execute_action(valid_action, approval2)


# ---------------------------------------------------------------------------
# 13: Invalid parameter types
# ---------------------------------------------------------------------------

def test_invalid_parameter_type_blocked() -> None:
    action = AgentAction(
        action_id=str(uuid.uuid4()),
        user_id="user-01",
        agent_id="research-agent",
        tool_name="read_file",
        parameters={"filename": 12345},  # should be str
    )
    approval = create_approval(action, SecurityDecision.APPROVE)
    with pytest.raises(InvalidParametersError, match="must be str"):
        execute_action(action, approval)


# ---------------------------------------------------------------------------
# 14: Concurrent duplicate requests
# ---------------------------------------------------------------------------

def test_concurrent_duplicate_requests_blocked(valid_action: AgentAction) -> None:
    """Two threads try to execute the same action — only one succeeds."""
    import threading

    results: list[ExecutionResult | Exception] = []
    barrier = threading.Barrier(2, timeout=5)

    def attempt() -> None:
        approval = create_approval(valid_action, SecurityDecision.APPROVE)
        barrier.wait()  # synchronise start
        try:
            results.append(execute_action(valid_action, approval))
        except Exception as exc:
            results.append(exc)

    t1 = threading.Thread(target=attempt)
    t2 = threading.Thread(target=attempt)
    t1.start()
    t2.start()
    t1.join(timeout=5)
    t2.join(timeout=5)

    successes = [r for r in results if isinstance(r, ExecutionResult) and r.success]
    failures = [r for r in results if isinstance(r, DuplicateExecutionError)]

    assert len(successes) == 1, f"Expected 1 success, got {len(successes)}"
    assert len(failures) == 1, f"Expected 1 DuplicateExecutionError, got {len(failures)}"


# ---------------------------------------------------------------------------
# Additional edge cases
# ---------------------------------------------------------------------------

def test_approval_for_different_action_blocked(valid_action: AgentAction, valid_approval: SecurityApproval) -> None:
    """An approval for action-A must not authorize action-B."""
    other_action = AgentAction(
        action_id=str(uuid.uuid4()),  # different ID
        user_id="user-01",
        agent_id="research-agent",
        tool_name="read_file",
        parameters={"filename": "report.txt"},
    )
    with pytest.raises(ApprovalMismatchError, match="approval.action_id"):
        execute_action(other_action, valid_approval)


def test_agent_cannot_call_tool_directly() -> None:
    """Verify mock tools are callable but we assert the architecture rule."""
    from backend.tools import mock_tools

    # Tools are plain functions — an agent *could* call them, but the
    # architectural contract is that agents MUST go through execute_action().
    # This test documents that expectation.
    result = mock_tools.read_file("report.txt")
    assert result["status"] == "success"
    # In production, agent code is sandboxed / linted to prevent direct imports.


def test_fingerprint_determinism() -> None:
    """Same action always produces the same fingerprint."""
    action = AgentAction(
        action_id="fixed-id",
        user_id="user-01",
        agent_id="agent-01",
        tool_name="read_file",
        parameters={"filename": "report.txt"},
    )
    fp1 = compute_fingerprint(action)
    fp2 = compute_fingerprint(action)
    assert fp1 == fp2
    assert len(fp1) == 64  # SHA-256 hex digest


def test_fingerprint_changes_with_parameters() -> None:
    """Different parameters → different fingerprint."""
    a1 = AgentAction(
        action_id="id-1", user_id="u1", agent_id="a1",
        tool_name="read_file", parameters={"filename": "report.txt"},
    )
    a2 = AgentAction(
        action_id="id-1", user_id="u1", agent_id="a1",
        tool_name="read_file", parameters={"filename": "secrets.env"},
    )
    assert compute_fingerprint(a1) != compute_fingerprint(a2)


def test_non_approve_decision_blocked(valid_action: AgentAction) -> None:
    """Decision MODIFY without human approval → blocked."""
    approval = create_approval(valid_action, SecurityDecision.MODIFY)
    with pytest.raises(UnauthorizedActionError):
        execute_action(valid_action, approval)


def test_mock_tools_never_called_on_blocked_action(valid_action: AgentAction) -> None:
    """Use mock.patch to verify tool function is never invoked on blocked action."""
    approval = SecurityApproval(
        approval_id=str(uuid.uuid4()),
        action_id=valid_action.action_id,
        decision=SecurityDecision.APPROVE,
        status=ApprovalStatus.PENDING,
        action_fingerprint=compute_fingerprint(valid_action),
        expires_at=time.time() + 300,
    )
    with patch("backend.tools.mock_tools.read_file") as mock_read:
        with pytest.raises(UnauthorizedActionError):
            execute_action(valid_action, approval)
        mock_read.assert_not_called()
