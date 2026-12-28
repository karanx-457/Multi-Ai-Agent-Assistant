from __future__ import annotations

import hashlib
import inspect
import json
import threading
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any, get_type_hints

from backend.exceptions import (
    ApprovalExpiredError,
    ApprovalMismatchError,
    DuplicateExecutionError,
    InvalidParametersError,
    UnauthorizedActionError,
)
from backend.tools.action_registry import get_tool


class ApprovalStatus(str, Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    ESCALATED = "ESCALATED"


class SecurityDecision(str, Enum):
    APPROVE = "APPROVE"
    ALLOW = "ALLOW"
    ESCALATE = "ESCALATE"
    MODIFY = "MODIFY"
    REJECT = "REJECT"


@dataclass(frozen=True)
class AgentAction:
    action_id: str
    user_id: str
    agent_id: str
    tool_name: str
    parameters: dict[str, Any] = field(default_factory=dict)
    resource: str = "default"
    purpose: str = ""
    risk_level: str = "low"


@dataclass(frozen=True)
class SecurityApproval:
    approval_id: str
    action_id: str
    decision: SecurityDecision
    status: ApprovalStatus
    action_fingerprint: str
    expires_at: float | str | None = None
    tool_name: str | None = None
    approved_by: str = "policy_engine"


@dataclass(frozen=True)
class ExecutionResult:
    action_id: str
    tool_name: str
    success: bool
    data: Any
    status: str = "executed"
    executed_at: str = field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )

    @property
    def output(self) -> Any:
        return self.data


# Thread-safe replay protection ledger
_EXECUTION_LOCK = threading.Lock()
_EXECUTED_ACTION_IDS: set[str] = set()


def reset_executed_actions() -> None:
    """Clear the executed action ledger (useful between test runs)."""
    with _EXECUTION_LOCK:
        _EXECUTED_ACTION_IDS.clear()


_clear_executed = reset_executed_actions


def compute_fingerprint(
    action_or_tool: AgentAction | str,
    parameters: dict[str, Any] | None = None,
) -> str:
    """Create a deterministic SHA-256 hash of the tool name and exact parameters."""
    if isinstance(action_or_tool, AgentAction):
        tool_name = action_or_tool.tool_name
        params = action_or_tool.parameters
    else:
        tool_name = action_or_tool
        params = parameters or {}

    canonical_payload = json.dumps(
        {"tool_name": tool_name, "parameters": params},
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical_payload.encode("utf-8")).hexdigest()


def create_approval(
    action: AgentAction,
    decision: SecurityDecision = SecurityDecision.APPROVE,
    approved_by: str = "policy_engine",
    ttl_seconds: int | float | None = 300,
    status: ApprovalStatus | None = None,
) -> SecurityApproval:
    """Issue a signed SecurityApproval bound to the action's exact fingerprint."""
    if status is None:
        if decision in {SecurityDecision.APPROVE, SecurityDecision.ALLOW}:
            status = ApprovalStatus.APPROVED
        elif decision == SecurityDecision.ESCALATE:
            status = ApprovalStatus.ESCALATED
        elif decision == SecurityDecision.MODIFY:
            status = ApprovalStatus.PENDING
        else:
            status = ApprovalStatus.REJECTED

    expires_at = (time.time() + ttl_seconds) if ttl_seconds is not None else None

    return SecurityApproval(
        approval_id=str(uuid.uuid4()),
        action_id=action.action_id,
        decision=decision,
        status=status,
        action_fingerprint=compute_fingerprint(action),
        expires_at=expires_at,
        tool_name=action.tool_name,
        approved_by=approved_by,
    )


def _is_expired(expires_at: float | str | None) -> bool:
    if expires_at is None:
        return False
    if isinstance(expires_at, (int, float)):
        return time.time() > float(expires_at)
    expiry_dt = datetime.fromisoformat(expires_at)
    if expiry_dt.tzinfo is None:
        expiry_dt = expiry_dt.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) > expiry_dt


def _validate_parameter_types(func: Any, bound_arguments: dict[str, Any]) -> None:
    """Enforce runtime type checking against the target tool's type annotations."""
    type_hints = get_type_hints(func)
    for param_name, expected_type in type_hints.items():
        if param_name == "return" or param_name not in bound_arguments:
            continue
        value = bound_arguments[param_name]
        if expected_type is str and not isinstance(value, str):
            raise InvalidParametersError(
                f"Parameter '{param_name}' must be str, got {type(value).__name__}."
            )
        if expected_type is int and (not isinstance(value, int) or isinstance(value, bool)):
            raise InvalidParametersError(
                f"Parameter '{param_name}' must be int, got {type(value).__name__}."
            )
        if expected_type is bool and not isinstance(value, bool):
            raise InvalidParametersError(
                f"Parameter '{param_name}' must be bool, got {type(value).__name__}."
            )


def execute_action(action: AgentAction, approval: SecurityApproval | None) -> ExecutionResult:
    """
    Verify approval presence, status, decision, expiration, action identity,
    exact parameter fingerprint, tool schema/types, and replay uniqueness before
    invoking any registered tool.
    """
    # 1. Require an approval object
    if approval is None:
        raise UnauthorizedActionError(
            f"No approval provided for action '{action.action_id}'."
        )

    # 2. Enforce APPROVED status and positive decision
    if approval.status != ApprovalStatus.APPROVED or approval.decision not in {
        SecurityDecision.APPROVE,
        SecurityDecision.ALLOW,
    }:
        raise UnauthorizedActionError(
            f"Blocked '{action.action_id}': status is '{approval.status.value}' "
            f"(decision: '{approval.decision.value}')."
        )

    # 3. Check whether the approval has expired
    if _is_expired(approval.expires_at):
        raise ApprovalExpiredError(
            f"Blocked '{action.action_id}': approval expired at {approval.expires_at}."
        )

    # 4. Verify approval belongs to this exact action ID
    if approval.action_id != action.action_id:
        raise ApprovalMismatchError(
            f"Approval mismatch: approval.action_id ('{approval.action_id}') "
            f"does not match action.action_id ('{action.action_id}')."
        )

    # 5. Verify tool name and exact parameters match the approved fingerprint
    if approval.tool_name is not None and approval.tool_name != action.tool_name:
        raise ApprovalMismatchError(
            f"Approval mismatch: approval.tool_name ('{approval.tool_name}') "
            f"does not match action.tool_name ('{action.tool_name}')."
        )

    current_fingerprint = compute_fingerprint(action)
    if current_fingerprint != approval.action_fingerprint:
        raise ApprovalMismatchError(
            f"Approval mismatch: runtime action fingerprint does not match approved fingerprint."
        )

    # 6. Look up tool in registry and validate arguments & runtime types
    registered_tool = get_tool(action.tool_name)
    try:
        sig = inspect.signature(registered_tool.func)
        bound_args = sig.bind(**action.parameters)
        bound_args.apply_defaults()
    except TypeError as exc:
        raise InvalidParametersError(
            f"Blocked '{action.action_id}': invalid parameters for '{action.tool_name}' ({exc})."
        ) from exc

    _validate_parameter_types(registered_tool.func, bound_args.arguments)

    # 7. Atomically check and record execution ID to block concurrent/replay duplicates
    with _EXECUTION_LOCK:
        if action.action_id in _EXECUTED_ACTION_IDS:
            raise DuplicateExecutionError(
                f"Blocked '{action.action_id}': action has already been executed."
            )
        _EXECUTED_ACTION_IDS.add(action.action_id)

    # 8. Invoke tool
    tool_result = registered_tool.func(*bound_args.args, **bound_args.kwargs)
    return ExecutionResult(
        action_id=action.action_id,
        tool_name=action.tool_name,
        success=True,
        data=tool_result,
        status="executed",
    )
