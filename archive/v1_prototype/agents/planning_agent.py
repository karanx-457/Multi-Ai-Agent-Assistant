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
