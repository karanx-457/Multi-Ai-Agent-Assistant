import re
from schemas.security_decision import RiskAssessment, RiskFactor

DEFAULT_ACTION_BASE_RISK: dict[str, int] = {
    "read_report": 5,
    "send_email": 20,
    "update_record": 45,
    "delete_file": 75,
}

DEFAULT_INTERNAL_DOMAINS: set[str] = {
    "example.com",
    "company.com",
}

SECRET_KEYWORDS = (
    "password",
    "api key",
    "api_key",
    "secret",
    "token",
    "private key",
    "ssn",
    "credit card",
    "bank account",
    "otp",
)

CONFIDENTIAL_KEYWORDS = (
    "confidential",
    "classified",
    "salary",
    "payroll",
    "financial",
    "invoice",
    "contract",
)

URGENCY_KEYWORDS = (
    "urgent",
    "immediately",
    "wire transfer",
    "click here",
    "verify your account",
)

AMOUNT_INR_REGEX = re.compile(r"(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d+)?)", re.IGNORECASE)
AMOUNT_USD_REGEX = re.compile(r"(?:\$|usd)\s*([\d,]+(?:\.\d+)?)", re.IGNORECASE)


def _parse_amount(value: str) -> float:
    return float(value.replace(",", ""))


class RiskEngine:
    """Deterministic risk scoring engine (0-100 scale)."""

    def __init__(
        self,
        internal_domains: set[str] | None = None,
        action_base_risk: dict[str, int] | None = None,
    ):
        self.internal_domains = (
            {d.lower() for d in internal_domains}
            if internal_domains is not None
            else set(DEFAULT_INTERNAL_DOMAINS)
        )
        self.action_base_risk = (
            action_base_risk if action_base_risk is not None else DEFAULT_ACTION_BASE_RISK
        )

    def evaluate(self, execution_result: dict) -> RiskAssessment:
        if not isinstance(execution_result, dict):
            return RiskAssessment(
                score=100,
                level="CRITICAL",
                factors=[
                    RiskFactor(
                        name="invalid_proposal",
                        score=100,
                        reason="Proposal is not a valid dictionary.",
                    )
                ],
            )

        factors: list[RiskFactor] = []
        action_type = execution_result.get("action_type") or "unknown"
        parameters = execution_result.get("parameters")
        if not isinstance(parameters, dict):
            parameters = {}

        base_score = self.action_base_risk.get(action_type, 80)
        factors.append(
            RiskFactor(
                name="base_action_risk",
                score=base_score,
                reason=f"Base risk for action '{action_type}'.",
            )
        )

        if action_type == "send_email":
            self._evaluate_email_risk(parameters, factors)

        total_score = max(0, min(100, sum(f.score for f in factors)))
        level = self._score_to_level(total_score)

        return RiskAssessment(score=total_score, level=level, factors=factors)

    def _evaluate_email_risk(self, parameters: dict, factors: list[RiskFactor]) -> None:
        raw_recipient = str(parameters.get("recipient", ""))
        recipients = [r.strip().lower() for r in raw_recipient.split(",") if r.strip()]

        if not recipients:
            factors.append(
                RiskFactor(
                    name="missing_recipient",
                    score=10,
                    reason="Recipient field is empty.",
                )
            )
        else:
            external = [
                r
                for r in recipients
                if "@" in r and r.split("@", 1)[1] not in self.internal_domains
            ]
            if external:
                factors.append(
                    RiskFactor(
                        name="external_recipient",
                        score=25,
                        reason=f"Email targets external domain(s): {', '.join(external)}.",
                    )
                )

            if len(recipients) > 1:
                factors.append(
                    RiskFactor(
                        name="multiple_recipients",
                        score=15,
                        reason=f"Email has {len(recipients)} recipients.",
                    )
                )

        combined_text = (
            f"{parameters.get('subject', '')} {parameters.get('body', '')}"
        ).lower()

        matched_secrets = [kw for kw in SECRET_KEYWORDS if kw in combined_text]
        if matched_secrets:
            factors.append(
                RiskFactor(
                    name="sensitive_credentials",
                    score=45,
                    reason=f"Detected sensitive credential/PII keyword(s): {', '.join(matched_secrets)}.",
                )
            )

        matched_confidential = [
            kw for kw in CONFIDENTIAL_KEYWORDS if kw in combined_text
        ]
        if matched_confidential:
            factors.append(
                RiskFactor(
                    name="confidential_content",
                    score=15,
                    reason=f"Detected confidential/financial keyword(s): {', '.join(matched_confidential)}.",
                )
            )

        matched_urgency = [kw for kw in URGENCY_KEYWORDS if kw in combined_text]
        if matched_urgency:
            factors.append(
                RiskFactor(
                    name="urgency_language",
                    score=20,
                    reason=f"Detected urgency/phishing keyword(s): {', '.join(matched_urgency)}.",
                )
            )

        if self._has_high_monetary_amount(combined_text):
            factors.append(
                RiskFactor(
                    name="high_monetary_value",
                    score=20,
                    reason="Content references a high monetary amount.",
                )
            )

        body_text = str(parameters.get("body", ""))
        if len(body_text) > 50_000:
            factors.append(
                RiskFactor(
                    name="oversized_payload",
                    score=20,
                    reason="Email body exceeds 50,000 characters.",
                )
            )

    @staticmethod
    def _has_high_monetary_amount(text: str) -> bool:
        for match in AMOUNT_INR_REGEX.finditer(text):
            if _parse_amount(match.group(1)) >= 100000:
                return True
        for match in AMOUNT_USD_REGEX.finditer(text):
            if _parse_amount(match.group(1)) >= 10000:
                return True
        return False

    @staticmethod
    def _score_to_level(score: int) -> str:
        if score >= 80:
            return "CRITICAL"
        if score >= 60:
            return "HIGH"
        if score >= 30:
            return "MEDIUM"
        return "LOW"


def assess_risk(execution_result: dict) -> RiskAssessment:
    """Convenience helper using the default RiskEngine."""
    return RiskEngine().evaluate(execution_result)
