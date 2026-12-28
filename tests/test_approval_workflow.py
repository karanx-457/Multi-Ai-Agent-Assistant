from copy import deepcopy
from uuid import uuid4

import pytest
from langgraph.types import Command

from agents import orchestrator
from security.approval_engine import create_approval_request, resolve_approval
from security.decision_engine import evaluate_action


@pytest.fixture
def proposal():
    return {
        "status": "PROPOSED",
        "action_type": "send_email",
        "parameters": {
            "recipient": "manager@example.com",
            "subject": "Demo Password",
            "body": "Fake password for the approval demo.",
        },
    }


@pytest.fixture
def workflow_run(monkeypatch, proposal):
    events = []
    monkeypatch.setattr(orchestrator, "research_agent", lambda task: "research")
    monkeypatch.setattr(orchestrator, "analysis_agent", lambda *args: "analysis")
    monkeypatch.setattr(orchestrator, "planning_agent", lambda *args: "plan")
    monkeypatch.setattr(orchestrator, "execution_agent", lambda *args: proposal)

    def log_action(role, action, gateway, *, approval_result=None):

        events.append("audit")

        return {
            "approval_status": (approval_result["status"] if approval_result else None)
        }

    def verify(task, action, gateway):
        events.append("verify")
        return {"execution_status": gateway["execution_status"]}

    monkeypatch.setattr(orchestrator, "log_action", log_action)
    monkeypatch.setattr(orchestrator, "verification_agent", verify)
    config = {"configurable": {"thread_id": str(uuid4())}}
    return config, events


@pytest.mark.parametrize(
    ("response", "request_status", "execution_status"),
    [
        ("APPROVE", "APPROVED", "SIMULATED_SUCCESS"),
        ("REJECT", "REJECTED", "BLOCKED"),
        ("invalid", "INVALIDATED", "BLOCKED"),
    ],
)
def test_escalation_pauses_and_resumes(
    workflow_run, proposal, response, request_status, execution_status
):
    config, events = workflow_run
    paused = orchestrator.app.invoke({"task": "demo", "user_role": "analyst"}, config)
    review = paused["__interrupt__"][0].value
    assert review["parameters"] == proposal["parameters"]
    assert review["approval_id"] == paused["approval_request"]["approval_id"]
    assert paused["approval_request"]["status"] == "PENDING"
    assert paused["gateway_result"]["executed_parameters"] is None
    assert events == ["audit"]

    result = orchestrator.app.invoke(
        Command(resume={"approval_id": review["approval_id"], "decision": response}),
        config,
    )
    assert result["approval_request"]["status"] == request_status
    assert result["approval_request"]["approval_id"] == review["approval_id"]
    assert result["gateway_result"]["requires_human_approval"] is False
    assert result["gateway_result"]["execution_status"] == execution_status
    assert result["gateway_result"]["executed_parameters"] == (
        proposal["parameters"] if request_status == "APPROVED" else None
    )
    assert result["audit_result"]["approval_status"] == request_status
    assert events == ["audit", "audit", "verify"]


@pytest.mark.parametrize(
    ("role", "recipient", "body", "expected_decision"),
    [
        ("viewer", "manager@example.com", "Fake password", "REJECT"),
        ("admin", "outside@external.org", "Fake password", "REJECT"),
        ("analyst", "outside@external.org", "Status report", "MODIFY"),
        ("analyst", "manager@example.com", "Status report", "APPROVE"),
    ],
)
def test_other_gateway_decisions_do_not_pause(
    workflow_run, proposal, role, recipient, body, expected_decision
):
    config, events = workflow_run
    proposal["parameters"].update(recipient=recipient, subject="Demo", body=body)
    result = orchestrator.app.invoke({"task": "demo", "user_role": role}, config)
    assert result["gateway_result"]["decision"] == expected_decision
    assert not result.get("__interrupt__")
    assert events == ["audit", "verify"]


@pytest.mark.parametrize("change", ["proposal", "approval_id"])
def test_approval_is_bound_to_original_request(proposal, change):
    gateway = evaluate_action(proposal, user_role="analyst")
    request = create_approval_request(proposal, gateway)
    response = {"approval_id": request["approval_id"], "decision": "APPROVE"}
    reviewed_proposal = deepcopy(proposal)
    if change == "proposal":
        reviewed_proposal["parameters"]["body"] = "Different body"
    else:
        response["approval_id"] = "previous-request"

    approval, result = resolve_approval(request, reviewed_proposal, gateway, response)
    assert approval["status"] == "INVALIDATED"
    assert result["decision"] == "REJECT"
    assert result["executed_parameters"] is None
