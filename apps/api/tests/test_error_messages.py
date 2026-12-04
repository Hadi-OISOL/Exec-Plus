"""Use case: Keeps the most common API error messages clear, friendly and non-leaky.

What it does: Checks sign-in, session, malformed request and missing-item replies keep their
stable codes while never echoing identifiers, SQL, stack traces or submitted values.
"""

from uuid import uuid4

from test_local_accounts_integration import register
from test_workspace_integration import identity

LEAKS = ("Traceback", "SELECT", "sqlalchemy", "psycopg", "UUID", "token")


def error(response):
    body = response.json()["error"]
    assert not any(leak in body["message"] for leak in LEAKS), body
    return body["code"], body["message"]


def test_common_errors_are_friendly_and_do_not_leak(integration):
    env = integration
    assert error(env.client.get("/workspaces")) == (
        "unauthenticated",
        "Please sign in to continue.",
    )
    expired = env.client.get("/workspaces", headers={"Authorization": "Bearer " + "x" * 43})
    assert error(expired) == ("unauthenticated", "Your session has ended. Please sign in again.")
    register(env)
    wrong = env.client.post(
        "/auth/login", json={"email": "native@example.test", "password": "not the password at all"}
    )
    code, message = error(wrong)
    assert code == "authentication_failed" and "not the password" not in message
    headers, _ = identity(env, "errors@example.test")
    missing_id = str(uuid4())
    missing = env.client.get(f"/workspaces/{missing_id}/datasets", headers=headers)
    code, message = error(missing)
    assert missing.status_code == 404 and missing_id not in message
    malformed = env.client.get("/workspaces/not-an-id/datasets", headers=headers)
    code, message = error(malformed)
    assert code == "invalid_request" and "not-an-id" not in message
