import json
from llm_client import llm
from schemas.action_proposal import ActionProposal


def execution_agent(task, planning_result):
    prompt = f"""
    You are an Execution Agent.

    Convert the plan into one structured action proposal.

    Rules:
    1. Only propose send_email actions.
    2. Never execute an action.
    3. Never grant security approval.
    4. Never invent recipient details.
    5. If required information is missing, use NEEDS_INPUT.
    6. If no external action is requested, use NO_ACTION.
    7. For send_email, require recipient, subject and body.
    8. For NEEDS_INPUT or NO_ACTION, use null action_type
       and empty parameters.
    9. Do not require SMTP credentials, sender credentials,
   server configuration or authentication details.
    10. Email delivery is handled by a separate controlled executor.
    11. Only require recipient, subject and body for an email proposal.
    12. Use exactly PROPOSED, NEEDS_INPUT or NO_ACTION as status.
    13. If the user requests only information, explanation,
    summarization or text generation, return NO_ACTION.
    14. For informational tasks, do not require audience,
    depth or format preferences.
    15. NEEDS_INPUT applies only when information required
    for a requested external action is missing.
    16. Rule 13 takes priority over missing optional preferences.  

    Instructions:
    The original user task is the primary source
    for determining the requested action.

   If the user explicitly requests sending an email
   and provides recipient, subject and body,
   return status PROPOSED.

   Do not treat missing optional email information
   or infrastructure credentials as blockers.

   If earlier agents incorrectly mark the plan as
   blocked because of optional information,
   do not blindly follow that conclusion.

   Only return NEEDS_INPUT when mandatory
   action parameters are genuinely missing.

   Never execute or authorize the proposed action.

    User task:
    {task}

    Planning result:
    {planning_result}     
    """

    schema = ActionProposal.model_json_schema()

    prompt += (
        "\nReturn only a valid JSON object."
        "\nDo not wrap the response inside a tool call."
        "\nFollow this exact JSON schema:\n" + json.dumps(schema)
    )

    structured_llm = llm.with_structured_output(ActionProposal, method="json_mode")

    response = structured_llm.invoke(prompt)

    return response.model_dump()
