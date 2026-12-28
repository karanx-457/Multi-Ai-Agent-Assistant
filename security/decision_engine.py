from schemas.security_decision import (
    PermissionResult,
    RiskAssessment,
    SecurityDecision,
)
from security.permission_engine import PermissionEngine
from security.risk_engine import RiskEngine


class DecisionEngine:
    """Combines permission and risk evaluations into a final authorization decision."""

    def __init__(
        self,
        medium_threshold: int = 30,
        high_threshold: int = 60,
        critical_threshold: int = 80,
    ):
        if not (0 <= medium_threshold < high_threshold <= critical_threshold <= 100):
            raise ValueError("Risk thresholds must satisfy 0 <= medium < high <= critical <= 100.")
        self.medium_threshold = medium_threshold
        self.high_threshold = high_threshold
        self.critical_threshold = critical_threshold

    def decide(
        self,
        execution_result: dict,
        permission: PermissionResult,
        risk: RiskAssessment,
    ) -> SecurityDecision:
        if permission.allowed is not True:
            return SecurityDecision(
                decision="REJECT",
                reason=f"Permission denied ({permission.matched_rule}): {permission.reason}",
                permission=permission,
                risk=risk,
                execution_status="BLOCKED",
                simulation=True,
                requires_human_approval=False,
            )

        if risk.score >= self.critical_threshold:
            return SecurityDecision(
                decision="REJECT",
                reason=f"Critical risk score ({risk.score}/100). Action blocked automatically.",
                permission=permission,
                risk=risk,
                execution_status="BLOCKED",
                simulation=True,
                requires_human_approval=False,
            )

        if risk.score >= self.high_threshold:
            return SecurityDecision(
                decision="ESCALATE",
                reason=f"High risk score ({risk.score}/100). Human approval required before execution.",
                permission=permission,
                risk=risk,
                execution_status="PENDING_HUMAN_APPROVAL",
                simulation=True,
                requires_human_approval=True,
            )

        if risk.score >= self.medium_threshold:
            factor_names = [f.name for f in risk.factors if f.name != "base_action_risk"]
            return SecurityDecision(
                decision="MODIFY",
                reason=(
                    f"Medium risk score ({risk.score}/100). "
                    "Review or modify flagged parameters before execution."
                ),
                permission=permission,
                risk=risk,
                execution_status="REQUIRES_MODIFICATION",
                simulation=True,
                requires_human_approval=False,
                suggested_modifications={
                    "review_flags": ", ".join(factor_names) if factor_names else "general_review"
                },
            )

        return SecurityDecision(
            decision="APPROVE",
            reason=(
                f"Permission granted and risk is low ({risk.score}/100). "
                "Simulated execution approved."
            ),
            permission=permission,
            risk=risk,
            execution_status="SIMULATED_SUCCESS",
            executed_parameters=dict(execution_result.get("parameters", {})),
            simulation=True,
            requires_human_approval=False,
        )


def evaluate_action(
    execution_result: dict,
    user_role: str = "analyst",
    permission_engine: PermissionEngine | None = None,
    risk_engine: RiskEngine | None = None,
    decision_engine: DecisionEngine | None = None,
) -> dict:
    """Run Permission -> Risk -> Decision pipeline and return a serializable dict."""
    perm_engine = permission_engine or PermissionEngine()
    r_engine = risk_engine or RiskEngine()
    dec_engine = decision_engine or DecisionEngine()

    permission = perm_engine.evaluate(execution_result, user_role=user_role)
    risk = r_engine.evaluate(execution_result)
    decision = dec_engine.decide(execution_result, permission, risk)
    return decision.model_dump()
