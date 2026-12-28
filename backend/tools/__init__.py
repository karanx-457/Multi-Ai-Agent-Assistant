"""
SentinelAI Tools Package — Controlled Execution Engine.

All agent tool invocations flow through this package. Agents never
call mock tools directly; only ``execution_service.execute_action()``
may invoke a registered tool after every security check passes.
"""
from backend.tools.execution_service import (
    AgentAction,
    ApprovalStatus,
    ExecutionResult,
    SecurityApproval,
    SecurityDecision,
    compute_fingerprint,
    create_approval,
    execute_action,
    reset_executed_actions,
)
from backend.tools.action_registry import list_tools

__all__ = [
    "AgentAction",
    "ApprovalStatus",
    "ExecutionResult",
    "SecurityApproval",
    "SecurityDecision",
    "compute_fingerprint",
    "create_approval",
    "execute_action",
    "list_tools",
    "reset_executed_actions",
]
