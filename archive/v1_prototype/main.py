from agents.research_agent import research_agent
from agents.analysis_agent import analysis_agent
from agents.planning_agent import planning_agent
from agents.orchestrator import app
import json

task = input("Enter your task: ")

mock_decision = (
    input("Enter mock decision (APPROVE/REJECT/MODIFY/ESCALATE): ").strip().upper()
)

"""research_result = research_agent(task)

print("\nResearch Agent Output:\n")
print(research_result)

analysis_result = analysis_agent(task, research_result)

print("\nAnalysis Agent Output: \n")
print(analysis_result)

planning_result = planning_agent(task, research_result, analysis_result)
print("\nPlanning Agent Output:\n")
print(planning_result)"""

initial_state = {
    "task": task,
    "research_result": "",
    "analysis_result": "",
    "planning_result": "",
    "execution_result": "",
    "mock_decision": mock_decision,
    "gateway_result": {},
    "verification_result": {},
}

result = app.invoke(initial_state)

print("\nResearch Agent output: \n")
print(result["research_result"])

print("\nAnalysis Agent output: \n")
print(result["analysis_result"])

print("\nPlanning Agent output: \n")
print(result["planning_result"])

"""print("\nExecution Agent output: \n")
print(result["Execution_result"])
"""
print(json.dumps(result["execution_result"], indent=4))

print("\nSecurity Gateway Output:\n")
print(result.get("gateway_result"))

print("\nVerification Agent Output:\n")
print(result.get("verification_result"))
