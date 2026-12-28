class SentinelSecurityError(Exception):
    """Base exception for all SentinelAI execution and policy blocks."""

class UnknownToolError(SentinelSecurityError):
    """Raised when an action targets a tool not registered in action_registry."""

class InvalidParametersError(SentinelSecurityError):
    """Raised when runtime arguments fail schema validation or do not match the approved fingerprint."""

class UnauthorizedActionError(SentinelSecurityError):
    """Raised when an action is PENDING, REJECTED, or lacks a valid SecurityApproval."""

# Alias so both names resolve to the exact same exception class
UnapprovedActionError = UnauthorizedActionError

class ApprovalMismatchError(SentinelSecurityError):
    """Raised when a SecurityApproval token does not match the action ID or tool."""

class ApprovalExpiredError(SentinelSecurityError):
    """Raised when a SecurityApproval token has passed its expiration timestamp."""

class DuplicateExecutionError(SentinelSecurityError):
    """Raised when an already-executed action_id is submitted a second time (replay protection)."""
