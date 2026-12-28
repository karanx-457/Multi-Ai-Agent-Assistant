import json
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4


def log_action(
    user_role: str,
    execution_result: dict,
    gateway_result: dict,
    *,
    approval_result: dict | None = None,
):

    audit_record = {
        "event_id": str(uuid4()),
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "user_role": user_role,
        "action_type": execution_result.get("action_type"),
        "permission": gateway_result.get("permission", {}).get("allowed", False),
        "risk_score": gateway_result.get("risk", {}).get("score"),
        "risk_level": gateway_result.get("risk", {}).get("level"),
        "decision": gateway_result.get("decision"),
        "execution_status": gateway_result.get("execution_status"),
        "simulation": gateway_result.get("simulation", True),
    }

    if gateway_result.get("execution_id"):
        audit_record["execution_id"] = gateway_result["execution_id"]

    if approval_result:
        audit_record["approval_id"] = approval_result["approval_id"]
        audit_record["approval_status"] = approval_result["status"]
        audit_record["reviewed_at"] = approval_result.get("reviewed_at")

    log_directory = Path("logs")

    log_directory.mkdir(exist_ok=True)

    log_file = log_directory / "audit.jsonl"

    with open(log_file, "a", encoding="utf-8") as file:
        file.write(json.dumps(audit_record) + "\n")

    return audit_record
