from langchain_core.tools import tool
from security_prototypes.action_interceptor import (
    ActionInterceptor,
    ActionBlockedError,
    protect_tool,
)

# Configure interceptor policies 
interceptor = ActionInterceptor(
    approval_required_tools={"execute_infra_action"},
    restricted_resources={"prod-secrets"},
)


@protect_tool(interceptor=interceptor, default_resource="production-cluster")
def execute_infra_action(action_step: str) -> str:
    return f"Executed: {action_step}"

def build_execution_tools(user_id: str, agent_id: str) -> str:
    @tool 
    def run_approved_step(action_step: str, purpose: str, resource: str) -> str:
        """Executes an operational step after security interception"""
        try:
           return execute_infra_action(
              user_id=user_id,
              agent_id=agent_id,
              purpose=purpose,
              resource=resource,
              action_step=action_step,
            )
        except ActionInterceptor as exc:

          return f"BLOCKED ({exc.decision.decision}): {exc.decision.reason}"
    return [run_approved_step]


    

    
