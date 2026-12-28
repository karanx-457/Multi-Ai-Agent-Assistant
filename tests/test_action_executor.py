import pytest

from agents.orchestrator import executor_node, route_after_approval, route_gateway
from security.action_executor import ControlledActionExecutor, execute_action


def _email_proposal(
    recipient: str = "manager@example.com",
    subject: str = "Weekly Status",
    body: str = "All tasks are on track.",
    status: str = "PROPOSED",
):
    return {
        "status": status,
        "action_type": "send_email",
        "parameters": {
            "recipient": recipient,
            "subject": subject,
            "body": body,
        },
        "reason": "Send email.",
    }


def _approved_decision():
    return {
        "decision": "APPROVE",
        "permission": {"allowed": True},
        "requires_human_approval": False,
    }


def test_execute_approved_send_email():
    proposal = _email_proposal()
    result = execute_action(proposal, _approved_decision())
    assert result["execution_id"].startswith("EXE-")
    assert result["decision"] == "APPROVE"
    assert result["action_type"] == "send_email"
    assert result["execution_status"] == "SIMULATED_SUCCESS"
    assert result["executed_parameters"] == proposal["parameters"]
    assert result["simulation"] is True


@pytest.mark.parametrize(
    "action_type,params",
    [
        ("read_report", {"report_id": "R-01"}),
        ("update_record", {"record_id": "REC-01", "field": "status"}),
        ("delete_file", {"path": "/tmp/demo.txt"}),
    ],
)
def test_execute_other_supported_actions(action_type, params):
    proposal = {"status": "PROPOSED", "action_type": action_type, "parameters": params}
    result = execute_action(proposal, _approved_decision())
    assert result["execution_status"] == "SIMULATED_SUCCESS"
    assert result["executed_parameters"] == params
    assert result["simulation"] is True


@pytest.mark.parametrize("decision", ["REJECT", "MODIFY", "ESCALATE", None, "UNKNOWN"])
def test_refuses_non_approved_decisions(decision):
    result = execute_action(_email_proposal(), {"decision": decision})
    assert result["execution_status"] == "NOT_EXECUTED"
    assert result["executed_parameters"] is None


def test_refuses_non_proposed_status():
    result = execute_action(_email_proposal(status="NO_ACTION"), _approved_decision())
    assert result["execution_status"] == "FAILED"
    assert result["executed_parameters"] is None


def test_refuses_unsupported_action_type():
    proposal = {
        "status": "PROPOSED",
        "action_type": "drop_database",
        "parameters": {},
    }
    result = execute_action(proposal, _approved_decision())
    assert result["execution_status"] == "FAILED"
    assert "Unsupported action_type" in result["reason"]


def test_missing_email_parameters_fails_cleanly():
    result = execute_action(_email_proposal(body=""), _approved_decision())
    assert result["execution_status"] == "FAILED"
    assert "Missing required email parameters" in result["reason"]


def test_handler_exception_returns_failed():
    def exploding_handler(parameters):
        raise RuntimeError("boom")

    executor = ControlledActionExecutor(handlers={"send_email": exploding_handler})
    result = executor.execute(_email_proposal(), _approved_decision())
    assert result["execution_status"] == "FAILED"
    assert "boom" in result["reason"]


def test_audit_log_records_executions():
    executor = ControlledActionExecutor()
    executor.execute(_email_proposal(), _approved_decision())
    executor.execute(_email_proposal(), {"decision": "REJECT"})
    log = executor.get_audit_log()
    assert len(log) == 2
    assert log[0]["execution_status"] == "SIMULATED_SUCCESS"
    assert log[1]["execution_status"] == "NOT_EXECUTED"


def test_orchestrator_routes_approved_to_executor():
    assert route_gateway({"gateway_result": {"decision": "APPROVE"}}) == "executor"
    assert route_gateway({"gateway_result": {"decision": "ESCALATE"}}) == "approval_request"
    assert route_gateway({"gateway_result": {"decision": "REJECT"}}) == "audit"
    assert route_gateway({"gateway_result": {"decision": "MODIFY"}}) == "audit"
    assert route_after_approval({"gateway_result": {"decision": "APPROVE"}}) == "executor"
    assert route_after_approval({"gateway_result": {"decision": "REJECT"}}) == "audit"


def test_executor_node_updates_gateway_with_execution_id():
    proposal = _email_proposal()
    state = {
        "execution_result": proposal,
        "gateway_result": {
            "decision": "APPROVE",
            "permission": {"allowed": True},
            "requires_human_approval": False,
            "execution_status": "SIMULATED_SUCCESS",
            "executed_parameters": None,
            "simulation": True,
        },
    }
    output = executor_node(state)
    assert output["executor_result"]["execution_status"] == "SIMULATED_SUCCESS"
    assert output["gateway_result"]["execution_id"] == output["executor_result"]["execution_id"]
    assert output["gateway_result"]["executed_parameters"] == proposal["parameters"]
