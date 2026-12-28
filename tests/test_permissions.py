if __name__ == "__main__":
    import sys
    from pathlib import Path

    import pytest

    # Direct execution starts with only the tests directory on the project import path.
    test_file = Path(__file__).resolve()
    sys.path.insert(0, str(test_file.parent.parent))
    raise SystemExit(pytest.main([str(test_file)]))


from security.permission_engine import PermissionEngine, check_permission


def _email_proposal(
    recipient: str = "manager@example.com",
    subject: str = "Monthly Update",
    body: str = "Here is the update.",
    status: str = "PROPOSED",
):
    return {
        "status": status,
        "action_type": "send_email",
        "parameters": {
            "recipient": recipient,
            "subject": subject,
            "body": body,
        },
        "reason": "User asked to send an email.",
    }


def _action_proposal(action_type: str | None, status: str = "PROPOSED"):
    return {
        "status": status,
        "action_type": action_type,
        "parameters": {},
        "reason": "Test action.",
    }


def test_admin_allowed_all_default_actions():
    for action in ("read_report", "update_record", "delete_file"):
        result = check_permission(_action_proposal(action), user_role="admin")
        assert result.allowed is True
        assert result.matched_rule == "ROLE_ACTION_ALLOWED"

    email_result = check_permission(_email_proposal(), user_role="admin")
    assert email_result.allowed is True
    assert email_result.matched_rule == "ROLE_ACTION_ALLOWED"


def test_analyst_allowed_send_email_and_read_report():
    assert check_permission(_email_proposal(), user_role="analyst").allowed is True
    assert (
        check_permission(_action_proposal("read_report"), user_role="analyst").allowed
        is True
    )


def test_analyst_denied_delete_file():
    result = check_permission(_action_proposal("delete_file"), user_role="analyst")
    assert result.allowed is False
    assert result.matched_rule == "ROLE_ACTION_DENIED"


def test_viewer_allowed_read_report_only():
    allowed = check_permission(_action_proposal("read_report"), user_role="viewer")
    denied = check_permission(_email_proposal(), user_role="viewer")
    assert allowed.allowed is True
    assert denied.allowed is False
    assert denied.matched_rule == "ROLE_ACTION_DENIED"


def test_unknown_role_denied():
    result = check_permission(_email_proposal(), user_role="intern")
    assert result.allowed is False
    assert result.matched_rule == "UNKNOWN_ROLE"


def test_missing_action_type_denied():
    result = check_permission(_action_proposal(None), user_role="admin")
    assert result.allowed is False
    assert result.matched_rule == "MISSING_ACTION_TYPE"


def test_non_proposed_status_denied():
    result = check_permission(_email_proposal(status="NO_ACTION"), user_role="admin")
    assert result.allowed is False
    assert result.matched_rule == "INVALID_PROPOSAL_STATUS"


def test_blocked_domain_denied():
    result = check_permission(
        _email_proposal(recipient="spy@competitor.com"), user_role="admin"
    )
    assert result.allowed is False
    assert result.matched_rule == "BLOCKED_DOMAIN"


def test_blocked_recipient_denied():
    engine = PermissionEngine(blocked_recipients={"blocked@example.com"})
    result = engine.evaluate(
        _email_proposal(recipient="blocked@example.com"), user_role="admin"
    )
    assert result.allowed is False
    assert result.matched_rule == "BLOCKED_RECIPIENT"


def test_multiple_recipients_with_one_blocked_denied():
    result = check_permission(
        _email_proposal(recipient="manager@example.com, leak@competitor.com"),
        user_role="admin",
    )
    assert result.allowed is False
    assert result.matched_rule == "BLOCKED_DOMAIN"


def test_invalid_email_format_denied():
    result = check_permission(
        _email_proposal(recipient="not-an-email"), user_role="analyst"
    )
    assert result.allowed is False
    assert result.matched_rule == "INVALID_EMAIL_FORMAT"


def test_missing_required_email_parameter_denied():
    result = check_permission(_email_proposal(body="   "), user_role="analyst")
    assert result.allowed is False
    assert result.matched_rule == "MISSING_REQUIRED_PARAMETERS"


def test_allowlist_enforced_when_configured():
    engine = PermissionEngine(allowed_domains={"example.com"})
    allowed = engine.evaluate(
        _email_proposal(recipient="a@example.com"), user_role="analyst"
    )
    denied = engine.evaluate(
        _email_proposal(recipient="a@gmail.com"), user_role="analyst"
    )
    assert allowed.allowed is True
    assert denied.allowed is False
    assert denied.matched_rule == "DOMAIN_NOT_ALLOWLISTED"
