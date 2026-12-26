from llm_client import llm


def research_agent(task):

    prompt = f"""
    You are a Research Agent.

    Your responsibility is to:
    1. Understand the user task.
    2. Identify required information.
    3. Identify missing information.
    4. Provide structured research findings.

    Do not execute any external actions.
    Do not invent information.

    User task: {task}
    """
    response = llm.invoke(prompt)

    return response.content
