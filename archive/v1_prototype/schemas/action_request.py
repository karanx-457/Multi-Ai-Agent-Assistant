from pydantic import BaseModel


class ActionRequest(BaseModel):
    action_id: str
    user_id: str
    action_type: str
    parameters: dict
