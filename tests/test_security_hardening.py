import pytest

from security.action_executor import ControlledActionExecutor, execute_action
from security.audit_logger import log_action
from security.decision_engine import DecisionEngine
from security.permission_engine import check_permission
from security.risk_engine import assess_risk


def _email_proposal(
    recipient: str = "manager@example.com",
    subject: str = "Weekly Status",
    body: str = "All tasks are on track.",
):
    return {
        "status": "PROPOSED",
        "action_type": "send_email",
        "parameters": {
            "recipient": recipient,
            "subject": subject,
            "body": body,
        },
        "reason": "Send email.",
    }


def test_permission_blocks_crlf_injection_in_subject():
    result = check_permission(
        _email_proposal(subject="Hello\r\nBcc: attacker@evil.com"),
        user_role="admin",
    )
    assert result.allowed is False
    assert result.matched_rule == "CRLF_INJECTION_DETECTED"


def test_permission_blocks_null_byte_in_body():
    result = check_permission(
        _email_proposal(body="normal text\x00hidden"),
        user_role="admin",
    )
    assert result.allowed is False
    assert result.matched_rule == "INVALID_CONTROL_CHARACTER"


def test_permission_blocks_subdomain_of_blocked_domain():
    result = check_permission(
        _email_proposal(recipient="user@sub.competitor.com"),
        user_role="admin",
    )
    assert result.allowed is False
    assert result.matched_rule == "BLOCKED_DOMAIN"


def test_permission_fails_closed_on_malformed_payload():
    assert check_permission("not-a-dict", user_role="admin").matched_rule == "INVALID_PROPOSAL_TYPE"
    bad_params = {"status": "PROPOSED", "action_type": "send_email", "parameters": "bad"}
    assert check_permission(bad_params, user_role="admin").matched_rule == "INVALID_PARAMETERS_TYPE"


def test_risk_fails_closed_on_invalid_payload():
    result = assess_risk("not-a-dict")
    assert result.score == 100
    assert result.level == "CRITICAL"


def test_risk_flags_oversized_email_body():
    result = assess_risk(_email_proposal(body="A" * 50_001))
    assert any(f.name == "oversized_payload" for f in result.factors)
    assert result.score >= 40


def test_decision_engine_rejects_invalid_thresholds():
    with pytest.raises(ValueError):
        DecisionEngine(medium_threshold=70, high_threshold=50, critical_threshold=80)


def test_executor_blocks_forged_approve_with_denied_permission():
    result = execute_action(
        _email_proposal(),
        {"decision": "APPROVE", "permission": {"allowed": False}},
    )
    assert result["execution_status"] == "NOT_EXECUTED"
    assert result["decision"] == "REJECT"


def test_executor_blocks_crlf_injection():
    result = execute_action(
        _email_proposal(subject="Hi\r\nBcc: evil@external.org"),
        {"decision": "APPROVE", "permission": {"allowed": True}},
    )
    assert result["execution_status"] == "FAILED"
    assert "Control characters" in result["reason"]


def test_executor_audit_log_is_immutable():
    executor = ControlledActionExecutor()
    record = executor.execute(
        _email_proposal(),
        {
            "decision": "APPROVE",
            "permission": {"allowed": True},
            "requires_human_approval": False,
        },
    )
    record["executed_parameters"]["recipient"] = "tampered@evil.com"
    audit_entry = executor.get_audit_log()[0]
    assert audit_entry["executed_parameters"]["recipient"] == "manager@example.com"


@pytest.mark.parametrize(
    "decision_payload",
    [
        {"decision": "APPROVE"},
        {"decision": "APPROVE", "permission": None},
        {"decision": "APPROVE", "permission": "granted"},
        {"decision": "APPROVE", "permission": {"allowed": "true"}},
    ],
)
def test_executor_rejects_approve_with_missing_or_malformed_permission(decision_payload):
    result = execute_action(_email_proposal(), decision_payload)
    assert result["decision"] == "REJECT"
    assert result["execution_status"] == "NOT_EXECUTED"
    assert result["executed_parameters"] is None


@pytest.mark.parametrize("pending_value", [True, "yes", None])
def test_executor_rejects_approve_when_human_approval_pending(pending_value):
    result = execute_action(
        _email_proposal(),
        {
            "decision": "APPROVE",
            "permission": {"allowed": True},
            "requires_human_approval": pending_value,
        },
    )
    assert result["decision"] == "REJECT"
    assert result["execution_status"] == "NOT_EXECUTED"
    assert result["executed_parameters"] is None


@pytest.mark.parametrize("bad_body", [None, "", "   ", 12345])
def test_executor_rejects_non_string_or_empty_email_body(bad_body):
    result = execute_action(
        _email_proposal(body=bad_body),
        {
            "decision": "APPROVE",
            "permission": {"allowed": True},
            "requires_human_approval": False,
        },
    )
    assert result["execution_status"] == "FAILED"
    assert result["executed_parameters"] is None


@pytest.mark.parametrize(
    "handler_response",
    [
        {},
        None,
        "ok",
        {"execution_status": "UNKNOWN"},
        {
            "execution_status": "SIMULATED_SUCCESS",
            "executed_parameters": {
                "recipient": "other@example.com",
                "subject": "Weekly Status",
                "body": "All tasks are on track.",
            },
        },
    ],
)
def test_executor_rejects_invalid_handler_responses(handler_response):
    executor = ControlledActionExecutor(
        handlers={"send_email": lambda params: handler_response}
    )
    result = executor.execute(
        _email_proposal(),
        {
            "decision": "APPROVE",
            "permission": {"allowed": True},
            "requires_human_approval": False,
        },
    )
    assert result["execution_status"] == "FAILED"
    assert result["executed_parameters"] is None


def test_audit_logger_records_execution_id(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    record = log_action(
        "analyst",
        {"action_type": "send_email"},
        {
            "decision": "APPROVE",
            "execution_id": "EXE-12345678",
            "execution_status": "SIMULATED_SUCCESS",
            "simulation": True,
            "permission": {"allowed": True},
            "risk": {"score": 20, "level": "LOW"},
        },
    )
    assert record["execution_id"] == "EXE-12345678"
    assert record["permission"] is True
