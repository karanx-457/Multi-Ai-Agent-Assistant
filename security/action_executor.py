from collections.abc import Callable
from copy import deepcopy
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4


def _default_send_email(parameters: dict[str, Any]) -> dict[str, Any]:
    required = ("recipient", "subject", "body")
    missing = [
        k
        for k in required
        if not isinstance(parameters.get(k), str) or not parameters[k].strip()
    ]
    if missing:
        raise ValueError(f"Missing required email parameters: {', '.join(missing)}.")
    for field in ("recipient", "subject"):
        value = str(parameters[field])
        if "\r" in value or "\n" in value or "\x00" in value:
            raise ValueError(f"Control characters are not allowed in '{field}'.")
    if "\x00" in str(parameters["body"]):
        raise ValueError("Null bytes are not allowed in 'body'.")
    return {
        "execution_status": "SIMULATED_SUCCESS",
        "executed_parameters": {k: str(parameters[k]) for k in required},
        "message": f"Simulated email delivery to {parameters['recipient']}.",
    }


def _default_read_report(parameters: dict[str, Any]) -> dict[str, Any]:
    return {
        "execution_status": "SIMULATED_SUCCESS",
        "executed_parameters": dict(parameters),
        "message": "Simulated report read completed.",
    }


def _default_update_record(parameters: dict[str, Any]) -> dict[str, Any]:
    return {
        "execution_status": "SIMULATED_SUCCESS",
        "executed_parameters": dict(parameters),
        "message": "Simulated record update completed.",
    }


def _default_delete_file(parameters: dict[str, Any]) -> dict[str, Any]:
    return {
        "execution_status": "SIMULATED_SUCCESS",
        "executed_parameters": dict(parameters),
        "message": "Simulated file deletion completed (no file deleted).",
    }


DEFAULT_HANDLERS: dict[str, Callable[[dict[str, Any]], dict[str, Any]]] = {
    "send_email": _default_send_email,
    "read_report": _default_read_report,
    "update_record": _default_update_record,
    "delete_file": _default_delete_file,
}


class ControlledActionExecutor:
    """Executes approved actions in a controlled, simulated, auditable sandbox."""

    def __init__(
        self,
        handlers: dict[str, Callable[[dict[str, Any]], dict[str, Any]]] | None = None,
        simulation: bool = True,
    ):
        self.handlers = dict(DEFAULT_HANDLERS) if handlers is None else dict(handlers)
        self.simulation = simulation
        self._audit_log: list[dict[str, Any]] = []

    def execute(
        self,
        execution_result: dict[str, Any],
        security_decision: dict[str, Any],
    ) -> dict[str, Any]:
        execution_id = f"EXE-{uuid4().hex[:8].upper()}"
        timestamp = datetime.now(timezone.utc).isoformat()

        if not isinstance(execution_result, dict) or not isinstance(
            security_decision, dict
        ):
            record = {
                "execution_id": execution_id,
                "timestamp": timestamp,
                "decision": "REJECT",
                "action_type": None,
                "execution_status": "NOT_EXECUTED",
                "executed_parameters": None,
                "simulation": self.simulation,
                "reason": "Invalid proposal or security decision payload.",
            }
            self._audit_log.append(record)
            return deepcopy(record)

        decision = security_decision.get("decision")
        permission = security_decision.get("permission")
        action_type = execution_result.get("action_type")
        parameters = execution_result.get("parameters")
        if parameters is None:
            parameters = {}

        if decision != "APPROVE":
            record = {
                "execution_id": execution_id,
                "timestamp": timestamp,
                "decision": decision or "REJECT",
                "action_type": action_type,
                "execution_status": "NOT_EXECUTED",
                "executed_parameters": None,
                "simulation": self.simulation,
                "reason": (
                    f"Executor refused action because security decision is '{decision}'."
                ),
            }
            self._audit_log.append(record)
            return deepcopy(record)

        if not isinstance(permission, dict) or permission.get("allowed") is not True:
            record = {
                "execution_id": execution_id,
                "timestamp": timestamp,
                "decision": "REJECT",
                "action_type": action_type,
                "execution_status": "NOT_EXECUTED",
                "executed_parameters": None,
                "simulation": self.simulation,
                "reason": "Executor refused action because permission was not granted.",
            }
            self._audit_log.append(record)
            return deepcopy(record)

        if security_decision.get("requires_human_approval", False) is not False:
            record = {
                "execution_id": execution_id,
                "timestamp": timestamp,
                "decision": "REJECT",
                "action_type": action_type,
                "execution_status": "NOT_EXECUTED",
                "executed_parameters": None,
                "simulation": self.simulation,
                "reason": "Executor refused action because human approval is pending.",
            }
            self._audit_log.append(record)
            return deepcopy(record)

        if (execution_result or {}).get("status") != "PROPOSED":
            record = {
                "execution_id": execution_id,
                "timestamp": timestamp,
                "decision": decision,
                "action_type": action_type,
                "execution_status": "FAILED",
                "executed_parameters": None,
                "simulation": self.simulation,
                "reason": "Only proposals with status 'PROPOSED' can be executed.",
            }
            self._audit_log.append(record)
            return deepcopy(record)

        if not isinstance(parameters, dict):
            record = {
                "execution_id": execution_id,
                "timestamp": timestamp,
                "decision": decision,
                "action_type": action_type,
                "execution_status": "FAILED",
                "executed_parameters": None,
                "simulation": self.simulation,
                "reason": "Proposal parameters must be a dictionary.",
            }
            self._audit_log.append(record)
            return deepcopy(record)

        handler = self.handlers.get(action_type) if action_type else None
        if handler is None:
            record = {
                "execution_id": execution_id,
                "timestamp": timestamp,
                "decision": decision,
                "action_type": action_type,
                "execution_status": "FAILED",
                "executed_parameters": None,
                "simulation": self.simulation,
                "reason": f"Unsupported action_type: '{action_type}'.",
            }
            self._audit_log.append(record)
            return deepcopy(record)

        try:
            handler_output = handler(dict(parameters))

            if not isinstance(handler_output, dict):
                raise ValueError("Invalid handler response")

            status = handler_output.get("execution_status")
            executed_params = handler_output.get("executed_parameters")

            if status != "SIMULATED_SUCCESS":
                raise ValueError("Handler did not confirm simulated execution")

            if executed_params != parameters:
                raise ValueError("Execution parameters do not match")

            message = handler_output.get("message", "Action executed.")
            record = {
                "execution_id": execution_id,
                "timestamp": timestamp,
                "decision": decision,
                "action_type": action_type,
                "execution_status": status,
                "executed_parameters": executed_params,
                "simulation": self.simulation,
                "reason": message,
            }
        except Exception as exc:
            record = {
                "execution_id": execution_id,
                "timestamp": timestamp,
                "decision": decision,
                "action_type": action_type,
                "execution_status": "FAILED",
                "executed_parameters": None,
                "simulation": self.simulation,
                "reason": f"Execution failed: {exc}",
            }

        self._audit_log.append(record)
        return deepcopy(record)

    def get_audit_log(self) -> list[dict[str, Any]]:
        """Return a deep copy of all recorded execution audit entries."""
        return deepcopy(self._audit_log)


def execute_action(
    execution_result: dict[str, Any],
    security_decision: dict[str, Any],
) -> dict[str, Any]:
    """Convenience helper using the default simulated ControlledActionExecutor."""
    return ControlledActionExecutor().execute(execution_result, security_decision)
