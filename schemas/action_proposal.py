from typing import Literal
from pydantic import BaseModel


class ActionProposal(BaseModel):
    status: Literal["PROPOSED", "NEEDS_INPUT", "NO_ACTION"]

    action_type: Literal["send_email"] | None
    parameters: dict[str, str]

    reason: str
