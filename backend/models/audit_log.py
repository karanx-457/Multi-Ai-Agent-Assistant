from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import DateTime, Index, JSON, String, Text, Uuid
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base

# Uses native PostgreSQL JSONB in production and standard JSON on SQLite
JsonType = JSON().with_variant(JSONB(), "postgresql")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    action_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    agent_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)

    # Action details (tool_name, parameters, resource, purpose)
    tool_name: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    action_details: Mapped[dict[str, Any]] = mapped_column(JsonType, nullable=False)

    # Security checks (permission check, fingerprint verification, expiration, replay check)
    security_checks: Mapped[dict[str, Any]] = mapped_column(JsonType, nullable=False)

    # Risk level & Policy Decision
    risk_level: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    decision: Mapped[str] = mapped_column(String(20), nullable=False, index=True)

    # Approval details (approval_id, status, approved_by, fingerprint, expires_at)
    approval_details: Mapped[dict[str, Any] | None] = mapped_column(
        JsonType, nullable=True
    )

    # Execution outcome (EXECUTED | BLOCKED | PENDING)
    execution_outcome: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    execution_result: Mapped[dict[str, Any] | None] = mapped_column(
        JsonType, nullable=True
    )
    error_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    # UTC Timestamp
    timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )

    __table_args__ = (
        Index("ix_audit_logs_user_timestamp", "user_id", "timestamp"),
        Index("ix_audit_logs_risk_decision", "risk_level", "decision"),
    )
