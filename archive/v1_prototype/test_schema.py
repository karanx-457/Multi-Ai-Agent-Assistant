from schemas.action_request import ActionRequest

request = ActionRequest(
    action_id="ACT-001",
    user_id="USER-001",
    action_type="send_email",
    parameters={"recipient": "manager@example.com", "subject": "Monthly Sales Report"},
)
print(request)
print(request.model_dump_json())
print(request.model_dump())
