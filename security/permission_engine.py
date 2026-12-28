import re
from schemas.security_decision import PermissionResult

DEFAULT_ROLE_PERMISSIONS: dict[str, set[str]] = {
    "admin": {"send_email", "read_report", "update_record", "delete_file"},
    "analyst": {"send_email", "read_report"},
    "viewer": {"read_report"},
}

DEFAULT_BLOCKED_DOMAINS: set[str] = {
    "malicious.com",
    "competitor.com",
    "phishing.example",
}

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class PermissionEngine:
    """Deterministic Role-Based and Policy-Based Access Control engine."""

    def __init__(
        self,
        role_permissions: dict[str, set[str]] | None = None,
        blocked_domains: set[str] | None = None,
        blocked_recipients: set[str] | None = None,
        allowed_domains: set[str] | None = None,
    ):
        self.role_permissions = (
            role_permissions
            if role_permissions is not None
            else DEFAULT_ROLE_PERMISSIONS
        )
        self.blocked_domains = (
            {d.lower() for d in blocked_domains}
            if blocked_domains is not None
            else set(DEFAULT_BLOCKED_DOMAINS)
        )
        self.blocked_recipients = (
            {r.lower() for r in blocked_recipients}
            if blocked_recipients is not None
            else set()
        )
        self.allowed_domains = (
            {d.lower() for d in allowed_domains}
            if allowed_domains is not None
            else None
        )

    def evaluate(
        self, execution_result: dict, user_role: str = "analyst"
    ) -> PermissionResult:
        role = (user_role if isinstance(user_role, str) else "unknown").strip().lower() or "unknown"

        if not isinstance(execution_result, dict):
            return PermissionResult(
                allowed=False,
                matched_rule="INVALID_PROPOSAL_TYPE",
                reason="Proposal must be a dictionary.",
                role=role,
            )

        if execution_result.get("status") != "PROPOSED":
            return PermissionResult(
                allowed=False,
                matched_rule="INVALID_PROPOSAL_STATUS",
                reason="Only proposals with status PROPOSED can be authorized.",
                role=role,
            )

        action_type = execution_result.get("action_type")
        if not action_type:
            return PermissionResult(
                allowed=False,
                matched_rule="MISSING_ACTION_TYPE",
                reason="Proposal does not specify an action_type.",
                role=role,
            )

        allowed_actions = self.role_permissions.get(role)
        if allowed_actions is None:
            return PermissionResult(
                allowed=False,
                matched_rule="UNKNOWN_ROLE",
                reason=f"Role '{role}' is not recognized by the permission policy.",
                role=role,
            )

        if action_type not in allowed_actions:
            return PermissionResult(
                allowed=False,
                matched_rule="ROLE_ACTION_DENIED",
                reason=f"Role '{role}' is not permitted to perform '{action_type}'.",
                role=role,
            )

        parameters = execution_result.get("parameters")
        if parameters is None:
            parameters = {}
        elif not isinstance(parameters, dict):
            return PermissionResult(
                allowed=False,
                matched_rule="INVALID_PARAMETERS_TYPE",
                reason="Proposal parameters must be a dictionary.",
                role=role,
            )

        if action_type == "send_email":
            param_check = self._validate_email_parameters(parameters, role)
            if param_check is not None:
                return param_check

        return PermissionResult(
            allowed=True,
            matched_rule="ROLE_ACTION_ALLOWED",
            reason=f"Role '{role}' is permitted to perform '{action_type}'.",
            role=role,
        )

    def _validate_email_parameters(
        self, parameters: dict, role: str
    ) -> PermissionResult | None:
        required_fields = ("recipient", "subject", "body")
        missing = [f for f in required_fields if not str(parameters.get(f, "")).strip()]
        if missing:
            return PermissionResult(
                allowed=False,
                matched_rule="MISSING_REQUIRED_PARAMETERS",
                reason=f"Missing required email parameters: {', '.join(missing)}.",
                role=role,
            )

        for header_field in ("recipient", "subject"):
            raw_val = str(parameters[header_field])
            if "\r" in raw_val or "\n" in raw_val or "\x00" in raw_val:
                return PermissionResult(
                    allowed=False,
                    matched_rule="CRLF_INJECTION_DETECTED",
                    reason=f"Control characters are not allowed in '{header_field}'.",
                    role=role,
                )

        if "\x00" in str(parameters["body"]):
            return PermissionResult(
                allowed=False,
                matched_rule="INVALID_CONTROL_CHARACTER",
                reason="Null bytes are not allowed in email body.",
                role=role,
            )

        raw_recipients = str(parameters["recipient"])
        recipients = [r.strip() for r in raw_recipients.split(",") if r.strip()]
        if not recipients:
            return PermissionResult(
                allowed=False,
                matched_rule="INVALID_RECIPIENT",
                reason="No valid recipient email address provided.",
                role=role,
            )

        for email in recipients:
            email_lower = email.lower()
            if not EMAIL_REGEX.match(email_lower):
                return PermissionResult(
                    allowed=False,
                    matched_rule="INVALID_EMAIL_FORMAT",
                    reason=f"Invalid recipient email format: '{email}'.",
                    role=role,
                )

            if email_lower in self.blocked_recipients:
                return PermissionResult(
                    allowed=False,
                    matched_rule="BLOCKED_RECIPIENT",
                    reason=f"Recipient '{email}' is blocked by policy.",
                    role=role,
                )

            domain = email_lower.split("@", 1)[1]
            if any(
                domain == blocked or domain.endswith(f".{blocked}")
                for blocked in self.blocked_domains
            ):
                return PermissionResult(
                    allowed=False,
                    matched_rule="BLOCKED_DOMAIN",
                    reason=f"Recipient domain '{domain}' is blocked by policy.",
                    role=role,
                )

            if self.allowed_domains is not None and domain not in self.allowed_domains:
                return PermissionResult(
                    allowed=False,
                    matched_rule="DOMAIN_NOT_ALLOWLISTED",
                    reason=f"Recipient domain '{domain}' is not in the allowlist.",
                    role=role,
                )

        return None


def check_permission(
    execution_result: dict, user_role: str = "analyst"
) -> PermissionResult:
    """Convenience helper using the default PermissionEngine."""
    return PermissionEngine().evaluate(execution_result, user_role=user_role)
