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
    User task:
    {task}

    Planning result:
    {planning_result}     
    """

    structured_llm = llm.with_structured_output(ActionProposal)

    response = structured_llm.invoke(prompt)
    return response.model_dump()
