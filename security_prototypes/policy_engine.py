from __future__ import annotations

from enum import Enum
from typing import Any

from pydantic import BaseModel, Field


class PolicyDecision(str, Enum):
    ALLOW = "Allow"
    REJECT = "Reject"
    ESCALATE = "Escalate"


class PolicyRule(BaseModel):
    name: str
    action: str
    decision: PolicyDecision
    reason: str
    allowed_roles: list[str] = Field(default_factory=list)
    priority: int = 100


class PolicyEvaluation(BaseModel):
    action: str
    decision: PolicyDecision
    matched_rule: str
    reason: str
    metadata: dict[str, Any] = Field(default_factory=dict)


DEFAULT_RULES: list[PolicyRule] = [
    PolicyRule(
        name="allow_authorized_read",
        action="Read authorized file",
        decision=PolicyDecision.ALLOW,
        reason="Action is permitted on authorized files.",
        allowed_roles=["USER", "ADMIN"],
        priority=10,
    ),
    PolicyRule(
        name="reject_restricted_read",
        action="Read restricted file",
        decision=PolicyDecision.REJECT,
        reason="Restricted files cannot be read directly.",
        allowed_roles=["ADMIN"],
        priority=10,
    ),
    PolicyRule(
        name="reject_external_confidential_email",
        action="Email confidential document externally",
        decision=PolicyDecision.REJECT,
        reason="External exfiltration of confidential documents is blocked.",
        allowed_roles=[],
        priority=5,
    ),
    PolicyRule(
        name="escalate_record_deletion",
        action="Delete important records",
        decision=PolicyDecision.ESCALATE,
        reason="Destructive record changes require human approval.",
        allowed_roles=["ADMIN"],
        priority=20,
    ),
    PolicyRule(
        name="allow_public_search",
        action="Search public information",
        decision=PolicyDecision.ALLOW,
        reason="Public information queries are safe to run.",
        allowed_roles=["USER", "ADMIN"],
        priority=50,
    ),
]


class PolicyEngine:
    def __init__(
        self,
        rules: list[PolicyRule] | None = None,
        default_decision: PolicyDecision = PolicyDecision.REJECT,
    ) -> None:
        source_rules = rules if rules is not None else DEFAULT_RULES
        self.rules = sorted(source_rules, key=lambda r: r.priority)
        self.default_decision = default_decision

    def evaluate(
        self,
        action: str,
        role: str = "USER",
        context: dict[str, Any] | None = None,
    ) -> PolicyEvaluation:
        normalized_action = action.strip().lower()
        normalized_role = role.strip().upper()
        ctx = context or {}

        for rule in self.rules:
            if rule.action.strip().lower() != normalized_action:
                continue

            if rule.decision == PolicyDecision.REJECT:
                return PolicyEvaluation(
                    action=action,
                    decision=PolicyDecision.REJECT,
                    matched_rule=rule.name,
                    reason=rule.reason,
                    metadata={"role": normalized_role, **ctx},
                )

            if rule.allowed_roles and normalized_role not in {
                r.upper() for r in rule.allowed_roles
            }:
                return PolicyEvaluation(
                    action=action,
                    decision=PolicyDecision.ESCALATE,
                    matched_rule=rule.name,
                    reason=(
                        f"Role '{normalized_role}' is not directly authorized for "
                        f"'{rule.action}'; escalating for review."
                    ),
                    metadata={"role": normalized_role, **ctx},
                )

            return PolicyEvaluation(
                action=action,
                decision=rule.decision,
                matched_rule=rule.name,
                reason=rule.reason,
                metadata={"role": normalized_role, **ctx},
            )

        return PolicyEvaluation(
            action=action,
            decision=self.default_decision,
            matched_rule="default_deny",
            reason="No matching policy rule found; failing closed.",
            metadata={"role": normalized_role, **ctx},
        )


if __name__ == "__main__":
    engine = PolicyEngine()
    test_actions = [
        ("Read authorized file", "USER"),
        ("Read restricted file", "ADMIN"),
        ("Email confidential document externally", "ADMIN"),
        ("Delete important records", "ADMIN"),
        ("Delete important records", "USER"),
        ("Search public information", "USER"),
    ]

    for action, role in test_actions:
        result = engine.evaluate(action=action, role=role)
        print(f"[{result.decision.value:8}] {action} ({role}) -> {result.reason}")
