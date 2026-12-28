from langgraph.graph import StateGraph, START, END

from agents.state import AgentState

from agents.research_agent import research_agent
from agents.analysis_agent import analysis_agent
from agents.planning_agent import planning_agent
from agents.execution_agent import execution_agent
from tools.mock_gateway import mock_gateway

from agents.verification_agent import verification_agent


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

    result = mock_gateway(state["execution_result"], state["mock_decision"])

    return {"gateway_result": result}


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


# creates workflow
workflow = StateGraph(AgentState)

# Register Nodes
workflow.add_node("research", research_node)
workflow.add_node("analysis", analysis_node)
workflow.add_node("planning", planning_node)
workflow.add_node("execution", execution_node)
workflow.add_node("gateway", gateway_node)
workflow.add_node("verification", verification_node)

# Add edges
workflow.add_edge(START, "research")
workflow.add_edge("research", "analysis")
workflow.add_edge("analysis", "planning")
workflow.add_edge("planning", "execution")
workflow.add_conditional_edges(
    "execution", route_execution, {"gateway": "gateway", "finish": END}
)
workflow.add_edge("gateway", "verification")
workflow.add_edge("verification", END)

# Compile
app = workflow.compile()
