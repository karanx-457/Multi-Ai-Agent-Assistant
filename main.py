import json
from uuid import uuid4

from langgraph.types import Command

from agents.orchestrator import app

task = input("Enter your task: ")

user_role = (
    input("Enter demo user role (admin/analyst/viewer): ").strip().lower() or "unknown"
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
    "user_role": user_role,
    "research_result": "",
    "analysis_result": "",
    "planning_result": "",
    "execution_result": {},
    "gateway_result": {},
    "verification_result": {},
    "audit_result": {},
}

config = {"configurable": {"thread_id": str(uuid4())}}
result = app.invoke(initial_state, config=config)

if result.get("__interrupt__"):
    review = result["__interrupt__"][0].value
    print("\nHuman Approval Required\n")
    print(json.dumps(review, indent=4))

    decision = input("\nEnter human decision (APPROVE/REJECT): ").strip().upper()
    while decision not in {"APPROVE", "REJECT"}:
        decision = input("Enter APPROVE or REJECT: ").strip().upper()

    result = app.invoke(
        Command(resume={"approval_id": review["approval_id"], "decision": decision}),
        config=config,
    )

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
print(json.dumps(result.get("gateway_result"), indent=4))

if result.get("executor_result"):
    print("\nControlled Action Executor Output:\n")
    print(json.dumps(result.get("executor_result"), indent=4))

print("\nVerification Agent Output:\n")
print(result.get("verification_result"))

print("\nAudit Log Output:\n")
print(json.dumps(result.get("audit_result", {}), indent=4))
