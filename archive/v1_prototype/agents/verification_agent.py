from llm_client import llm


def verification_agent(task, execution_result, gateway_result):

    decision = gateway_result.get("decision")

    execution_status = gateway_result.get("execution_status")

    expected = execution_result.get("parameters", {})

    actual = gateway_result.get("executed_parameters")

    if decision == "REJECT":
        status = "NOT_EXECUTED"
        reason = "Security Gateway rejected the action."

    elif decision == "ESCALATE":
        status = "PENDING_APPROVAL"
        reason = "Human approval is required."

    elif execution_status == "FAILED":
        status = "FAILED"
        reason = "Action execution failed."

    elif decision == "MODIFY":
        status = "PENDING_MODIFICATION"
        reason = "Modified action requires review before execution."

    elif decision == "APPROVE" and execution_status == "SIMULATED_SUCCESS":

        if expected == actual:
            status = "SIMULATION_VERIFIED"
            reason = "Expected and simulated parameters match."

        else:
            status = "FAILED"
            reason = "Execution parameters do not match."

    else:
        status = "NOT_VERIFIED"
        reason = "Valid execution evidence is unavailable."

    prompt = f"""
    You are a Verification Agent.

    Verification status: {status}
    Reason: {reason}

    Explain the result in two simple sentences.
    Do not change the verification status.
    Do not claim that a simulated action actually occurred.
    """

    response = llm.invoke(prompt)

    return {"status": status, "reason": reason, "summary": response.content}
