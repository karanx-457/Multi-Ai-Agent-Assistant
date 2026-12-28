from typing import Literal
from pydantic import BaseModel, Field


class PermissionResult(BaseModel):
    allowed: bool
    matched_rule: str
    reason: str
    role: str


class RiskFactor(BaseModel):
    name: str
    score: int
    reason: str


class RiskAssessment(BaseModel):
    score: int = Field(ge=0, le=100)
    level: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
    factors: list[RiskFactor] = Field(default_factory=list)


class SecurityDecision(BaseModel):
    decision: Literal["APPROVE", "MODIFY", "ESCALATE", "REJECT"]
    reason: str
    permission: PermissionResult
    risk: RiskAssessment
    execution_status: str | None = None
    executed_parameters: dict[str, str] | None = None
    simulation: bool = True
    requires_human_approval: bool = False
    suggested_modifications: dict[str, str] | None = None
