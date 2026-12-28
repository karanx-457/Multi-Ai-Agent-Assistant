from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.database import get_db_session
from backend.models.audit_log import AuditLog
from backend.tools.execution_service import (
    AgentAction,
    ExecutionResult,
    SecurityApproval,
    execute_action,
)


def record_audit_event(
    *,
    action: AgentAction,
    security_checks: dict[str, Any],
    decision: str,
    approval: SecurityApproval | None = None,
    result: ExecutionResult | None = None,
    error: Exception | None = None,
    db: Session | None = None,
) -> AuditLog:
    """Persist an immutable audit record for any proposed action outcome."""
    if result is not None and result.success:
        outcome = "EXECUTED"
    elif error is not None:
        outcome = "BLOCKED"
    else:
        outcome = "PENDING"

    approval_payload = (
        {
            "approval_id": approval.approval_id,
            "status": approval.status.value,
            "decision": approval.decision.value,
            "approved_by": approval.approved_by,
            "action_fingerprint": approval.action_fingerprint,
            "expires_at": approval.expires_at,
        }
        if approval is not None
        else None
    )

    result_payload = (
        {
            "success": result.success,
            "status": result.status,
            "data": result.data,
            "executed_at": result.executed_at,
        }
        if result is not None
        else (
            {
                "success": False,
                "error_type": type(error).__name__,
                "error_message": str(error),
            }
            if error is not None
            else None
        )
    )

    entry = AuditLog(
        action_id=action.action_id,
        user_id=action.user_id,
        agent_id=action.agent_id,
        tool_name=action.tool_name,
        action_details={
            "tool_name": action.tool_name,
            "parameters": action.parameters,
            "resource": action.resource,
            "purpose": action.purpose,
        },
        security_checks=security_checks,
        risk_level=action.risk_level.upper(),
        decision=decision.upper(),
        approval_details=approval_payload,
        execution_outcome=outcome,
        execution_result=result_payload,
        error_reason=str(error) if error is not None else None,
    )

    if db is not None:
        db.add(entry)
        db.flush()
        return entry

    with get_db_session() as session:
        session.add(entry)
        session.flush()
        session.refresh(entry)
        return entry


def execute_and_audit(
    action: AgentAction,
    approval: SecurityApproval | None,
    risk_factors: list[str] | None = None,
    db: Session | None = None,
) -> ExecutionResult:
    """Execute an action through the Controlled Execution Engine and log the outcome."""
    checks: dict[str, Any] = {
        "approval_present": approval is not None,
        "risk_factors": risk_factors or [],
    }
    decision = approval.decision.value if approval is not None else "NO_APPROVAL"

    try:
        result = execute_action(action, approval)
        checks["all_security_gates_passed"] = True
        record_audit_event(
            action=action,
            security_checks=checks,
            decision=decision,
            approval=approval,
            result=result,
            db=db,
        )
        return result
    except Exception as exc:
        checks["all_security_gates_passed"] = False
        checks["failed_gate"] = type(exc).__name__
        record_audit_event(
            action=action,
            security_checks=checks,
            decision=decision,
            approval=approval,
            error=exc,
            db=db,
        )
        raise


def get_audit_trail_for_action(action_id: str) -> list[AuditLog]:
    """Retrieve all audit entries associated with a specific action_id."""
    with get_db_session() as session:
        stmt = (
            select(AuditLog)
            .where(AuditLog.action_id == action_id)
            .order_by(AuditLog.timestamp.asc())
        )
        return list(session.scalars(stmt).all())
