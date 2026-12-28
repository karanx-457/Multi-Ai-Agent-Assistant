import uuid
import logging
from datetime import datetime, timezone
from functools import wraps
from typing import Any, Callable, Literal
from pydantic import BaseModel, Field

logger = logging.getLogger("security.interceptor")


# 1. Common Action Schema
class AgentAction(BaseModel):
    action_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    agent_id: str
    tool_name: str
    parameters: dict[str, Any]
    purpose: str
    resource: str


class InterceptionDecision(BaseModel):
    allowed: bool
    decision: Literal["ALLOW", "DENY", "REQUIRE_APPROVAL"]
    reason: str
    timestamp: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )


class ActionBlockedError(PermissionError):
    """Raised when the ActionInterceptor denies or holds an action."""

    def __init__(self, action: AgentAction, decision: InterceptionDecision):
        self.action = action
        self.decision = decision
        super().__init__(
            f"[{decision.decision}] Action '{action.tool_name}' on '{action.resource}' "
            f"by agent '{action.agent_id}' blocked: {decision.reason}"
        )


# 2. Core Action Interceptor
class ActionInterceptor:
    def __init__(
        self,
        blocked_tools: set[str] | None = None,
        approval_required_tools: set[str] | None = None,
        restricted_resources: set[str] | None = None,
    ):
        self.blocked_tools = blocked_tools or set()
        self.approval_required_tools = approval_required_tools or set()
        self.restricted_resources = restricted_resources or set()
        self.audit_log: list[dict[str, Any]] = []

    def evaluate(self, action: AgentAction) -> InterceptionDecision:
        """Evaluates policy rules against a normalized AgentAction."""
        if not action.purpose.strip():
            return InterceptionDecision(
                allowed=False,
                decision="DENY",
                reason="Missing explicit action purpose.",
            )

        if action.tool_name in self.blocked_tools:
            return InterceptionDecision(
                allowed=False,
                decision="DENY",
                reason=f"Tool '{action.tool_name}' is globally blocked by policy.",
            )

        if any(res in action.resource for res in self.restricted_resources):
            return InterceptionDecision(
                allowed=False,
                decision="DENY",
                reason=f"Resource '{action.resource}' is restricted.",
            )

        if action.tool_name in self.approval_required_tools:
            return InterceptionDecision(
                allowed=False,
                decision="REQUIRE_APPROVAL",
                reason=f"Tool '{action.tool_name}' requires explicit human approval.",
            )

        return InterceptionDecision(
            allowed=True,
            decision="ALLOW",
            reason="Passed all security checks.",
        )

    def intercept_and_run(
        self,
        action: AgentAction,
        tool_fn: Callable[..., Any],
    ) -> Any:
        """Logs, evaluates, and executes the tool only if allowed."""
        decision = self.evaluate(action)

        audit_entry = {
            "action": action.model_dump(),
            "decision": decision.model_dump(),
        }
        self.audit_log.append(audit_entry)
        logger.info("INTERCEPTOR_AUDIT: %s", audit_entry)

        if not decision.allowed:
            raise ActionBlockedError(action, decision)

        return tool_fn(**action.parameters)


# Default singleton instance (configure per environment)
default_interceptor = ActionInterceptor(
    approval_required_tools={"mock_execute_action"},
    restricted_resources={"/etc/", "prod-db-delete"},
)


# 3. Decorator to Wrap Any Protected Tool
def protect_tool(
    interceptor: ActionInterceptor = default_interceptor,
    default_resource: str = "unspecified",
):
    """
    Wraps a Python function so every invocation requires security context
    and routes through ActionInterceptor before running.
    """

    def decorator(func: Callable[..., Any]) -> Callable[..., Any]:
        @wraps(func)
        def wrapper(
            *,
            user_id: str,
            agent_id: str,
            purpose: str,
            resource: str = default_resource,
            **tool_kwargs: Any,
        ) -> Any:
            action = AgentAction(
                user_id=user_id,
                agent_id=agent_id,
                tool_name=func.__name__,
                parameters=tool_kwargs,
                purpose=purpose,
                resource=resource,
            )
            return interceptor.intercept_and_run(action, func)

        return wrapper

    return decorator
