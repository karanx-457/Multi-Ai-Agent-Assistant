from llm_client import llm


def analysis_agent(task, research_result):
    from llm_client import llm


def analysis_agent(task, research_result):

    prompt = f"""
    # Yahan analysis agent ke instructions likh
    You are an Analysis Agent.

    Your responsibilities are:

    1. Analyze the research findings.
    2. Evaluate whether the task is feasible.
    3. Identify missing prerequisites.
    4. Identify task dependencies and limitations.
    5. Provide recommendations for the Planning Agent.

   Do not invent information.
   Do not execute any actions.
   Do not grant security permissions.
   Keep the analysis concise.
    User task: {task}

    Research findings: {research_result}
    """

    response = llm.invoke(prompt)
    return response.content
    # Response ka content return kar
