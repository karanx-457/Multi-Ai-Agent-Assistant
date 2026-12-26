from typing import TypedDict


class AgentState(TypedDict):
    task: str
    research_result: str
    analysis_result: str
    planning_result: str
    execution_result: dict

    mock_decision: str
    gateway_result: dict
    verification_result: dict
