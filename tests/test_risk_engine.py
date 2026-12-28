from security.risk_engine import assess_risk


def _email_proposal(
    recipient: str = "manager@example.com",
    subject: str = "Weekly Status",
    body: str = "All tasks are on track.",
):
    return {
        "status": "PROPOSED",
        "action_type": "send_email",
        "parameters": {
            "recipient": recipient,
            "subject": subject,
            "body": body,
        },
        "reason": "Send email.",
    }


def test_low_risk_internal_email():
    result = assess_risk(_email_proposal())
    assert result.score == 20
    assert result.level == "LOW"


def test_medium_risk_external_email():
    result = assess_risk(_email_proposal(recipient="client@external.org"))
    assert result.score == 45
    assert result.level == "MEDIUM"
    assert any(f.name == "external_recipient" for f in result.factors)


def test_high_risk_credentials_internal_email():
    result = assess_risk(
        _email_proposal(subject="Credentials", body="Here is your api_key and password.")
    )
    assert result.score == 65
    assert result.level == "HIGH"
    assert any(f.name == "sensitive_credentials" for f in result.factors)


def test_critical_risk_external_with_secret_and_urgency():
    result = assess_risk(
        _email_proposal(
            recipient="someone@external.org",
            subject="URGENT transfer",
            body="Please send password immediately for wire transfer of $50000.",
        )
    )
    assert result.score == 100
    assert result.level == "CRITICAL"


def test_high_inr_amount_increases_risk():
    result = assess_risk(
        _email_proposal(
            subject="Sales Report",
            body="December revenue was Rs. 500000.",
        )
    )
    assert result.score == 40
    assert result.level == "MEDIUM"
    assert any(f.name == "high_monetary_value" for f in result.factors)


def test_delete_file_is_high_risk():
    result = assess_risk(
        {"status": "PROPOSED", "action_type": "delete_file", "parameters": {"path": "/tmp/a"}}
    )
    assert result.score == 75
    assert result.level == "HIGH"
