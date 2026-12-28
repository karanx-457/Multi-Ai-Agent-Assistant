from agents.orchestrator import gateway_node


def test_gateway_failure_blocks_action(monkeypatch):

    def broken_gateway(*args, **kwargs):
        raise RuntimeError("Simulated gateway failure")

    monkeypatch.setattr("agents.orchestrator.evaluate_action", broken_gateway)

    state = {
        "user_role": "analyst",
        "execution_result": {
            "status": "PROPOSED",
            "action_type": "send_email",
            "parameters": {
                "recipient": "manager@example.com",
                "subject": "Weekly Status",
                "body": "All tasks are on track.",
            },
        },
    }

    result = gateway_node(state)["gateway_result"]

    assert result["decision"] == "REJECT"
    assert result["execution_status"] == "BLOCKED"
