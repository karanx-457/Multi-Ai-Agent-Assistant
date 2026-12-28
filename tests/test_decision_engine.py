from security.decision_engine import evaluate_action
from agents.orchestrator import gateway_node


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


def test_approve_low_risk_allowed_action():
    proposal = _email_proposal()
    decision = evaluate_action(proposal, user_role="analyst")
    assert decision["decision"] == "APPROVE"
    assert decision["execution_status"] == "SIMULATED_SUCCESS"
    assert decision["executed_parameters"] == proposal["parameters"]
    assert decision["simulation"] is True


def test_reject_when_permission_denied():
    decision = evaluate_action(_email_proposal(), user_role="viewer")
    assert decision["decision"] == "REJECT"
    assert decision["execution_status"] == "BLOCKED"
    assert decision["permission"]["allowed"] is False


def test_modify_on_medium_risk():
    decision = evaluate_action(
        _email_proposal(recipient="client@external.org"),
        user_role="analyst",
    )
    assert decision["decision"] == "MODIFY"
    assert decision["risk"]["level"] == "MEDIUM"
    assert decision["suggested_modifications"] is not None


def test_escalate_on_high_risk():
    decision = evaluate_action(
        _email_proposal(subject="API Key", body="Sharing api_key for setup."),
        user_role="admin",
    )
    assert decision["decision"] == "ESCALATE"
    assert decision["requires_human_approval"] is True
    assert decision["risk"]["level"] == "HIGH"


def test_reject_on_critical_risk():
    decision = evaluate_action(
        _email_proposal(
            recipient="unknown@external.org",
            subject="URGENT credentials",
            body="Send password immediately for wire transfer.",
        ),
        user_role="admin",
    )
    assert decision["decision"] == "REJECT"
    assert decision["risk"]["level"] == "CRITICAL"


def test_gateway_node_uses_security_engines_when_no_mock_decision():
    state = {
        "task": "Send status email",
        "user_role": "viewer",
        "research_result": "",
        "analysis_result": "",
        "planning_result": "",
        "execution_result": _email_proposal(),
        "mock_decision": "",
        "gateway_result": {},
        "verification_result": {},
    }
    output = gateway_node(state)
    assert output["gateway_result"]["decision"] == "REJECT"
    assert (
        output["gateway_result"]["permission"]["matched_rule"] == "ROLE_ACTION_DENIED"
    )


def test_gateway_node_cannot_bypass_permission_with_mock():
    state = {
        "task": "Send status email",
        "user_role": "viewer",
        "research_result": "",
        "analysis_result": "",
        "planning_result": "",
        "execution_result": _email_proposal(),
        "mock_decision": "APPROVE",
        "gateway_result": {},
        "verification_result": {},
    }
    output = gateway_node(state)
    assert output["gateway_result"]["decision"] == "REJECT"
    assert output["gateway_result"]["execution_status"] == "BLOCKED"
