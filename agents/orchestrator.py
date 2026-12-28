from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import interrupt

from security.approval_engine import create_approval_request, resolve_approval
import logging
from security.audit_logger import log_action
from schemas.security_decision import PermissionResult, RiskAssessment, SecurityDecision

from langgraph.graph import StateGraph, START, END

from agents.state import AgentState

from agents.research_agent import research_agent
from agents.analysis_agent import analysis_agent
from agents.planning_agent import planning_agent
from agents.execution_agent import execution_agent
from security.action_executor import execute_action
from security.decision_engine import evaluate_action

from agents.verification_agent import verification_agent

logger = logging.getLogger(__name__)


def research_node(state: AgentState):
    result = research_agent(state["task"])
    return {"research_result": result}


def analysis_node(state: AgentState):
    result = analysis_agent(state["task"], state["research_result"])

    return {"analysis_result": result}


def planning_node(state: AgentState):
    result = planning_agent(
        state["task"], state["research_result"], state["analysis_result"]
    )
    return {"planning_result": result}


def execution_node(state: AgentState):
    result = execution_agent(state["task"], state["planning_result"])
    return {"execution_result": result}


def gateway_node(state: AgentState):

    user_role = state.get("user_role") or "unknown"

    try:

        result = evaluate_action(state["execution_result"], user_role=user_role)

    except Exception as error:

        logger.error("Gateway failure: %s", type(error).__name__)

        result = SecurityDecision(
            decision="REJECT",
            reason="Security evaluation failed.",
            permission=PermissionResult(
                allowed=False,
                matched_rule="GATEWAY_ERROR",
                reason="Authorization could not be verified.",
                role=user_role,
            ),
            risk=RiskAssessment(score=100, level="CRITICAL"),
            execution_status="BLOCKED",
            simulation=True,
        ).model_dump()

    return {"gateway_result": result}


def approval_request_node(state: AgentState):

    request = create_approval_request(
        state["execution_result"], state["gateway_result"]
    )

    return {"approval_request": request}


def human_approval_node(state: AgentState):

    request = state["approval_request"]

    response = interrupt(
        {
            "approval_id": request["approval_id"],
            "action_type": request["action_type"],
            "parameters": state["execution_result"]["parameters"],
            "risk_score": request["risk_score"],
        }
    )

    approval_result, gateway_result = resolve_approval(
        request, state["execution_result"], state["gateway_result"], response
    )

    return {"approval_request": approval_result, "gateway_result": gateway_result}


def executor_node(state: AgentState):
    exec_result = execute_action(state["execution_result"], state["gateway_result"])
    updated_gateway = dict(state["gateway_result"])
    updated_gateway["execution_id"] = exec_result["execution_id"]
    if state["gateway_result"].get("decision") == "APPROVE":
        updated_gateway["execution_status"] = exec_result["execution_status"]
        updated_gateway["executed_parameters"] = exec_result["executed_parameters"]
        updated_gateway["simulation"] = exec_result["simulation"]
    return {"executor_result": exec_result, "gateway_result": updated_gateway}


def audit_node(state: AgentState):

    result = log_action(
        state["user_role"],
        state["execution_result"],
        state["gateway_result"],
        approval_result=state.get("approval_request"),
    )

    return {"audit_result": result}


def verification_node(state: AgentState):
    result = verification_agent(
        state["task"], state["execution_result"], state["gateway_result"]
    )
    return {"verification_result": result}


def route_execution(state: AgentState):

    status = state["execution_result"].get("status")

    if status == "PROPOSED":
        return "gateway"

    else:
        return "finish"


def route_gateway(state: AgentState):

    decision = state["gateway_result"]["decision"]

    if decision == "ESCALATE":
        return "approval_request"

    if decision == "APPROVE":
        return "executor"

    return "audit"


def route_after_approval(state: AgentState):

    if state["gateway_result"].get("decision") == "APPROVE":
        return "executor"

    return "audit"


# creates workflow
workflow = StateGraph(AgentState)

# Register Nodes
workflow.add_node("research", research_node)
workflow.add_node("analysis", analysis_node)
workflow.add_node("planning", planning_node)
workflow.add_node("execution", execution_node)
workflow.add_node("gateway", gateway_node)
workflow.add_node("executor", executor_node)
workflow.add_node("verification", verification_node)
workflow.add_node("audit", audit_node)
workflow.add_node("approval_request", approval_request_node)
workflow.add_node("pending_audit", audit_node)
workflow.add_node("human_approval", human_approval_node)

# Add edges
workflow.add_edge(START, "research")
workflow.add_edge("research", "analysis")
workflow.add_edge("analysis", "planning")
workflow.add_edge("planning", "execution")
workflow.add_conditional_edges(
    "execution", route_execution, {"gateway": "gateway", "finish": END}
)
workflow.add_conditional_edges(
    "gateway",
    route_gateway,
    {"approval_request": "approval_request", "executor": "executor", "audit": "audit"},
)

workflow.add_edge("approval_request", "pending_audit")
workflow.add_edge("pending_audit", "human_approval")
workflow.add_conditional_edges(
    "human_approval",
    route_after_approval,
    {"executor": "executor", "audit": "audit"},
)
workflow.add_edge("executor", "audit")
workflow.add_edge("audit", "verification")
workflow.add_edge("verification", END)

# Compile
checkpointer = InMemorySaver()

app = workflow.compile(checkpointer=checkpointer)
