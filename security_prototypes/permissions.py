from enum import Enum
import posixpath
from typing import Dict, Optional, Set
from pydantic import BaseModel, Field


class UserRole(str, Enum):
    USER = "user"
    ADMIN = "admin"


class ResourceClassification(str, Enum):
    PUBLIC = "public"
    INTERNAL = "internal"
    ADMIN_ONLY = "admin_only"


class SecurityContext(BaseModel):
    """Represents who is triggering the action and through which agent."""
    user_id: str
    role: UserRole
    agent_name: str
    session_id: Optional[str] = None


class PermissionDeniedError(Exception):
    """Raised whenever a user, agent, tool, or resource violates policy."""
    def __init__(self, reason: str, context: SecurityContext, tool_name: str, resource: Optional[str] = None):
        self.reason = reason
        self.context = context
        self.tool_name = tool_name
        self.resource = resource
        super().__init__(
            f"[PERMISSION DENIED] Role='{context.role.value}' | Agent='{context.agent_name}' | "
            f"Tool='{tool_name}' | Resource='{resource}' -> {reason}"
        )


class PermissionPolicy(BaseModel):
    """Defines allowlists and clearance levels for a Research, Analysis & Planning multi-agent system."""
    # 1. User Role -> Allowed Tools
    role_tools: Dict[UserRole, Set[str]] = Field(default_factory=lambda: {
        UserRole.USER: {
            "web_search",
            "search_docs",
            "read_file",
            "query_analytics_db",
            "save_plan",
        },
        UserRole.ADMIN: {"*"},  # Wildcard: all tools (including admin/system config tools)
    })

    # 2. User Role -> Allowed Resource Classifications
    role_clearance: Dict[UserRole, Set[ResourceClassification]] = Field(default_factory=lambda: {
        UserRole.USER: {ResourceClassification.PUBLIC, ResourceClassification.INTERNAL},
        UserRole.ADMIN: {
            ResourceClassification.PUBLIC,
            ResourceClassification.INTERNAL,
            ResourceClassification.ADMIN_ONLY,
        },
    })

    # 3. Agent Name -> Allowed Tools (Scoped to Research, Analysis, and Planning agents)
    agent_tools: Dict[str, Set[str]] = Field(default_factory=lambda: {
        "research_agent": {"web_search", "search_docs", "read_file"},
        "analysis_agent": {"read_file", "query_analytics_db"},
        "planning_agent": {"read_file", "save_plan"},
    })

    # 4. Path/Resource Prefix -> Classification Mapping
    resource_rules: Dict[str, ResourceClassification] = Field(default_factory=lambda: {
        "/public/": ResourceClassification.PUBLIC,
        "/docs/": ResourceClassification.PUBLIC,
        "/workspace/": ResourceClassification.INTERNAL,
        "/plans/": ResourceClassification.INTERNAL,
        "/admin/": ResourceClassification.ADMIN_ONLY,
        "/secrets/": ResourceClassification.ADMIN_ONLY,
        "/config/": ResourceClassification.ADMIN_ONLY,
    })


class PermissionEngine:
    def __init__(self, policy: Optional[PermissionPolicy] = None):
        self.policy = policy or PermissionPolicy()

    def classify_resource(self, resource_path: str) -> ResourceClassification:
        """Determines the sensitivity level of a file, folder, or data resource."""
        normalized = "/" + resource_path.replace("\\", "/").lstrip("/")
        # Collapse '..' traversal segments (e.g. /plans/../admin/ -> /admin/)
        resolved = posixpath.normpath(normalized)

        for prefix, classification in self.policy.resource_rules.items():
            if resolved.startswith(prefix) or resolved == prefix.rstrip("/"):
                return classification

        # Default to ADMIN_ONLY (fail-closed) if resource path is unrecognized
        return ResourceClassification.ADMIN_ONLY

    def authorize(
        self,
        context: SecurityContext,
        tool_name: str,
        resource: Optional[str] = None,
    ) -> bool:
        """
        Evaluates permissions in strict order:
        1. Agent-level tool permission
        2. User-level tool permission
        3. Resource-level access restriction
        Raises PermissionDeniedError on any failure.
        """
        # 1. Check Agent Permissions
        allowed_agent_tools = self.policy.agent_tools.get(context.agent_name, set())
        if "*" not in allowed_agent_tools and tool_name not in allowed_agent_tools:
            raise PermissionDeniedError(
                reason=f"Agent '{context.agent_name}' is not authorized to invoke tool '{tool_name}'.",
                context=context,
                tool_name=tool_name,
                resource=resource,
            )

        # 2. Check User Role Tool Permissions
        allowed_user_tools = self.policy.role_tools.get(context.role, set())
        if "*" not in allowed_user_tools and tool_name not in allowed_user_tools:
            raise PermissionDeniedError(
                reason=f"User role '{context.role.value}' is not permitted to use tool '{tool_name}'.",
                context=context,
                tool_name=tool_name,
                resource=resource,
            )

        # 3. Check Resource Access Restrictions (if a target resource is specified)
        if resource:
            classification = self.classify_resource(resource)
            allowed_clearances = self.policy.role_clearance.get(context.role, set())
            if classification not in allowed_clearances:
                raise PermissionDeniedError(
                    reason=(
                        f"Resource '{resource}' requires '{classification.value}' clearance, "
                        f"which role '{context.role.value}' lacks."
                    ),
                    context=context,
                    tool_name=tool_name,
                    resource=resource,
                )

        return True
