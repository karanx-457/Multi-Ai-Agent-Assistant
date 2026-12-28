import json
import hashlib

from uuid import uuid4
from datetime import datetime, timezone


def generate_action_hash(execution_result: dict):

    payload = json.dumps(execution_result, sort_keys=True)

    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def create_approval_request(execution_result: dict, gateway_result: dict):

    if gateway_result["decision"] != "ESCALATE":
        raise ValueError("Action does not require escalation")

    return {
        "approval_id": str(uuid4()),
        "action_hash": generate_action_hash(execution_result),
        "action_type": execution_result["action_type"],
        "risk_score": gateway_result["risk"]["score"],
        "status": "PENDING",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }


def process_approval(
    approval_request: dict, execution_result: dict, human_decision: str
):

    if not isinstance(human_decision, str):
        raise ValueError("Invalid human decision")

    if approval_request["status"] != "PENDING":
        raise ValueError("Approval request already processed")

    current_hash = generate_action_hash(execution_result)

    if current_hash != approval_request["action_hash"]:
        approval_request["status"] = "INVALIDATED"

    elif human_decision.strip().upper() == "APPROVE":
        approval_request["status"] = "APPROVED"

    elif human_decision.strip().upper() == "REJECT":
        approval_request["status"] = "REJECTED"

    else:
        raise ValueError("Invalid human decision")

    approval_request["reviewed_at"] = datetime.now(timezone.utc).isoformat()

    return approval_request


def resolve_approval(
    approval_request: dict,
    execution_result: dict,
    gateway_result: dict,
    response: object,
) -> tuple[dict, dict]:
    """Apply a reviewer response to the pending request and gateway decision."""
    try:
        if (
            gateway_result.get("decision") != "ESCALATE"
            or gateway_result.get("permission", {}).get("allowed") is not True
            or execution_result.get("status") != "PROPOSED"
        ):
            raise ValueError("Action is not eligible for human approval")

        if (
            not isinstance(response, dict)
            or response.get("approval_id") != approval_request["approval_id"]
        ):
            raise ValueError("Response does not match the pending approval request")

        approval_result = process_approval(
            approval_request.copy(), execution_result, response.get("decision")
        )

    except ValueError:
        approval_result = {
            **approval_request,
            "status": "INVALIDATED",
            "reviewed_at": datetime.now(timezone.utc).isoformat(),
        }

    approved = approval_result["status"] == "APPROVED"
    reasons = {
        "APPROVED": "Human reviewer approved the action for simulated execution.",
        "REJECTED": "Human reviewer rejected the action.",
        "INVALIDATED": "The proposal changed or the approval response was invalid.",
    }
    return approval_result, {
        **gateway_result,
        "decision": "APPROVE" if approved else "REJECT",
        "reason": reasons[approval_result["status"]],
        "execution_status": "SIMULATED_SUCCESS" if approved else "BLOCKED",
        "executed_parameters": (
            execution_result.get("parameters", {}) if approved else None
        ),
        "simulation": True,
        "requires_human_approval": False,
    }
