from __future__ import annotations
from typing import Any


def read_file(filename: str) -> dict[str, Any]:
    """Mock tool: reads content from a file."""
    return {
        "status": "success",
        "data": f"[MOCK READ] Contents of '{filename}': Q4 revenue grew 18% year-over-year.",
    }


def search_documents(query: str) -> dict[str, Any]:
    """Mock tool: searches internal documents."""
    return {
        "status": "success",
        "data": [
            {"title": f"Doc 1 matching '{query}'", "snippet": "Relevant match 1"},
            {"title": f"Doc 2 matching '{query}'", "snippet": "Relevant match 2"},
        ],
    }


def send_email(recipient: str, content: str) -> dict[str, Any]:
    """Mock tool: sends an external email."""
    return {
        "status": "success",
        "data": {
            "recipient": recipient,
            "content": content,
            "simulated": True,
        },
    }
