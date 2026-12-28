from llm_client import llm


def planning_agent(task, research_result, analysis_result):
    prompt = f"""
    You are a Planning Agent.

    Your responsibilities are:

   1. Create a step-by-step plan to complete the user task.
   2. Identify required actions and their dependencies.
   3. Identify missing prerequisites.
   4. Identify actions that require security authorization.
   5. Define the expected outcome.
  
  You are part of a security-aware multi-agent system.

Your responsibility is to prepare an action proposal,
not to directly execute external actions.

For a send_email proposal, the mandatory fields are:
- recipient
- subject
- body

Do not request SMTP configuration, passwords,
API keys, OAuth tokens or sender credentials.

CC, BCC, attachments, signatures and formatting
are optional unless explicitly required by the user.

If the mandatory fields are provided, consider
the action ready for security evaluation.

The independent Security Gateway determines
whether the action is authorized.

   Do not execute any actions.
   Do not invent missing information.
   Do not grant security permissions.
   If required information is missing, mark the plan as blocked.
   Keep the plan concise and practical.

    User task: {task}

    Research findings: {research_result}

    Analysis findings: {analysis_result}
    """
    response = llm.invoke(prompt)
    return response.content
