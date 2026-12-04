"""Use case: Proves self-service email verification and emailed password reset.

What it does: Uses an in-memory outbox (no real email) to cover single-use expiring links,
configurable gating, resend limits, no account enumeration, session revocation and the
0036 backfill that keeps existing accounts verified.
"""

import re
from datetime import timedelta

from alembic import command
from sqlalchemy import select

from execplus.infrastructure.persistence import schema as s
from test_local_accounts_integration import NEXT_PASSWORD, PASSWORD, login, register
from test_workspace_integration import identity

EMAIL = "native@example.test"


class Outbox:
    def __init__(self, fail: bool = False) -> None:
        self.sent: list[tuple[str, str, str]] = []
        self.fail = fail

    def send(self, recipient, subject, body, delivery_id):
        if self.fail:
            raise OSError("fictional mail outage")
        self.sent.append((recipient, subject, body))


def mailbox(env, mode="notice", fail=False):
    outbox = Outbox(fail)
    env.runtime.accounts.email = outbox
    env.runtime.accounts.verification = mode
    return outbox


def token_from(body):
    return re.search(r"/verify\?token=([A-Za-z0-9_\-]+)", body).group(1)


def code_from(body):
    return re.search(r"one-time code: (\S+)", body).group(1)


def verify(env, token):
    return env.client.post("/auth/verify-email", json={"token": token})


def test_signup_emails_a_single_use_link_that_verifies_the_account(integration):
    env = integration
    outbox = mailbox(env)
    response = register(env)
    assert "confirm your address" in response.json()["message"]
    [(recipient, subject, body)] = outbox.sent
    assert recipient == EMAIL and subject == "Confirm your email for Osalytix"
    assert "Osalytix" in body and "ExecPlus" not in body and "Syntelio" not in body
    token = token_from(body)
    with env.engine.connect() as connection:
        stored = connection.execute(select(s.account_email_verifications)).mappings().one()
    assert token not in repr(dict(stored))
    headers, _ = login(env)
    account = env.client.get("/auth/account", headers=headers).json()
    assert account["email_verified"] is False and account["email_verification"] == "notice"
    assert env.client.get("/workspaces", headers=headers).status_code == 200
    assert verify(env, "x" * 43).json()["error"]["code"] == "verification_invalid"
    confirmed = verify(env, token)
    assert confirmed.status_code == 200, confirmed.text
    assert env.client.get("/auth/account", headers=headers).json()["email_verified"] is True
    again = verify(env, token)
    assert again.status_code == 400 and again.json()["error"]["code"] == "verification_invalid"
    events = [
        event["action"]
        for event in env.client.get("/auth/account/events", headers=headers).json()["events"]
    ]
    assert "verification.issued" in events and "email.verified" in events
    assert token not in str(events)


def test_required_mode_blocks_data_until_verified_but_keeps_account_routes(integration):
    env = integration
    outbox = mailbox(env, "required")
    register(env)
    first = token_from(outbox.sent[0][2])
    headers, _ = login(env)
    blocked = env.client.get("/workspaces", headers=headers)
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "email_not_verified"
    assert env.client.get("/auth/account", headers=headers).status_code == 200
    assert env.client.get("/me/profile", headers=headers).status_code == 200
    resent = env.client.post("/auth/verify-email/resend", headers=headers)
    assert resent.status_code == 202, resent.text
    assert len(outbox.sent) == 2
    assert verify(env, first).status_code == 400
    assert verify(env, token_from(outbox.sent[1][2])).status_code == 200
    assert env.client.get("/workspaces", headers=headers).status_code == 200
    assert env.client.post("/auth/verify-email/resend", headers=headers).status_code == 202
    assert len(outbox.sent) == 2
    operator, _ = identity(env, "operator-verified@example.test")
    assert env.client.get("/workspaces", headers=operator).status_code == 200


def test_expired_links_fail_and_resend_is_rate_limited(integration):
    env = integration
    outbox = mailbox(env, "required")
    register(env)
    token = token_from(outbox.sent[0][2])
    original = env.runtime.accounts.clock
    env.runtime.accounts.clock = lambda: original() + timedelta(hours=25)
    try:
        assert verify(env, token).json()["error"]["code"] == "verification_invalid"
    finally:
        env.runtime.accounts.clock = original
    headers, _ = login(env)
    codes = [
        env.client.post("/auth/verify-email/resend", headers=headers).status_code for _ in range(4)
    ]
    assert codes == [202, 202, 202, 429]


def test_failed_delivery_never_blocks_signup_and_is_recorded(integration):
    env = integration
    mailbox(env, fail=True)
    register(env)
    headers, _ = login(env)
    events = [
        event["action"]
        for event in env.client.get("/auth/account/events", headers=headers).json()["events"]
    ]
    assert "email.delivery_failed" in events
    failed = env.client.post("/auth/verify-email/resend", headers=headers)
    assert failed.status_code == 503 and failed.json()["error"]["code"] == "email_unavailable"


def test_self_service_reset_hides_accounts_and_revokes_sessions(integration):
    env = integration
    outbox = mailbox(env)
    register(env)
    headers, _ = login(env)
    outbox.sent.clear()
    known = env.client.post("/auth/reset-password/request", json={"email": EMAIL})
    unknown = env.client.post("/auth/reset-password/request", json={"email": "nobody@example.test"})
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    [(recipient, subject, body)] = outbox.sent
    assert recipient == EMAIL and subject == "Your Osalytix password reset code"
    code = code_from(body)
    assert "/reset?email=" in body
    reset = env.client.post(
        "/auth/reset-password", json={"email": EMAIL, "code": code, "new_password": NEXT_PASSWORD}
    )
    assert reset.status_code == 204, reset.text
    env.client.cookies.clear()
    assert env.client.get("/auth/me", headers=headers).status_code == 401
    assert (
        env.client.post("/auth/login", json={"email": EMAIL, "password": PASSWORD}).status_code
        == 401
    )
    login(env, password=NEXT_PASSWORD)
    reused = env.client.post(
        "/auth/reset-password", json={"email": EMAIL, "code": code, "new_password": PASSWORD}
    )
    assert reused.json()["error"]["code"] == "reset_code_invalid"
    limited = [
        env.client.post("/auth/reset-password/request", json={"email": EMAIL}).status_code
        for _ in range(3)
    ]
    assert limited == [202, 202, 429]


def test_options_follow_configured_email(integration):
    env = integration
    assert env.client.get("/auth/options").json() == {
        "local_registration_enabled": True,
        "email_verification": "off",
        "password_recovery": "operator_reset_code",
    }
    unsent = env.client.post("/auth/reset-password/request", json={"email": EMAIL})
    assert unsent.status_code == 202
    mailbox(env, "required")
    assert env.client.get("/auth/options").json()["email_verification"] == "required"
    assert env.client.get("/auth/options").json()["password_recovery"] == "email_code"


def test_0036_backfill_marks_existing_accounts_verified(integration):
    env = integration
    mailbox(env, "required")
    register(env)
    with env.engine.begin() as connection:
        env.config.attributes["connection"] = connection
        command.downgrade(env.config, "0035")
    with env.engine.begin() as connection:
        env.config.attributes["connection"] = connection
        command.upgrade(env.config, "head")
    headers, _ = login(env)
    assert env.client.get("/workspaces", headers=headers).status_code == 200
    assert env.client.get("/auth/account", headers=headers).json()["email_verified"] is True
