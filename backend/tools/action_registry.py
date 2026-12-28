from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

from backend.exceptions import UnknownToolError
from backend.tools import mock_tools

@dataclass(frozen=True)
class RegisteredTool:
    name: str
    func: Callable[..., Any]
    description: str
    is_external: bool = False

_TOOL_REGISTRY: dict[str, RegisteredTool] = {
    "read_file": RegisteredTool(
        name="read_file",
        func=mock_tools.read_file,
        description="Read contents of a local or authorized file.",
        is_external=False,
    ),
    "search_documents": RegisteredTool(
        name="search_documents",
        func=mock_tools.search_documents,
        description="Search indexed internal documents by query.",
        is_external=False,
    ),
    "send_email": RegisteredTool(
        name="send_email",
        func=mock_tools.send_email,
        description="Send an email to an external or internal recipient.",
        is_external=True,
    ),
}

def get_tool(tool_name: str) -> RegisteredTool:
    """Retrieve a registered tool or raise UnknownToolError."""
    tool = _TOOL_REGISTRY.get(tool_name)
    if tool is None:
        raise UnknownToolError(f"Tool '{tool_name}' is not registered.")
    return tool

def list_tools() -> list[str]:
    """Return all registered tool names."""
    return list(_TOOL_REGISTRY.keys())
