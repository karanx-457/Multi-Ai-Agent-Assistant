from agents.verification_agent import verification_agent

task = "Send monthly sales report to manager."

execution_result = {
    "action_type": "send_email",
    "parameters": {"recipient": "manager@example.com", "subject": "Sales Report"},
}

gateway_result = {"decision": "APPROVE"}


result = verification_agent(task, execution_result, gateway_result)

print(result)
