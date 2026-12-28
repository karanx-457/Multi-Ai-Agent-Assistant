from typing import NotRequired, TypedDict


class AgentState(TypedDict):
    task: str
    user_role: str
    research_result: str
    analysis_result: str
    planning_result: str
    execution_result: dict

    gateway_result: dict
    executor_result: NotRequired[dict]
    approval_request: NotRequired[dict]
    verification_result: dict
    audit_result: dict
