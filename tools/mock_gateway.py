def mock_gateway(execution_result, decision="APPROVE"):

    if execution_result.get("status") != "PROPOSED":

        return {"decision": "REJECT", "reason": "No valid action proposed."}

    if decision == "APPROVE":

        return {
            "decision": "APPROVE",
            "execution_status": "SIMULATED_SUCCESS",
            "executed_parameters": execution_result["parameters"],
            "simulation": True,
        }

    elif decision == "REJECT":

        return {"decision": "REJECT", "reason": "Action blocked by mock gateway."}

    elif decision == "ESCALATE":

        return {"decision": "ESCALATE", "reason": "Human approval required."}

    elif decision == "MODIFY":

        return {
            "decision": "MODIFY",
            "reason": "Action requires modification and review.",
        }

    else:

        return {"decision": "REJECT", "reason": "Unknown security decision."}
