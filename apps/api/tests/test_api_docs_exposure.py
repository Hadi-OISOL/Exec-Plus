"""Use case: Proves interactive API documentation is not public in deployed settings.

What it does: Checks Swagger UI, ReDoc and the OpenAPI document for local, public-local,
staging/production and explicit operator overrides without starting the runtime.
"""

import pytest
from fastapi.testclient import TestClient

from execplus.config import Settings
from execplus.main import create_app

PATHS = ("/openapi.json", "/docs", "/redoc")


def statuses(**overrides: object) -> set[int]:
    client = TestClient(create_app(Settings(_env_file=None, **overrides)))
    return {client.get(path).status_code for path in PATHS}


@pytest.mark.parametrize("environment", ["local", "test"])
def test_docs_stay_available_for_local_development(environment):
    assert statuses(environment=environment) == {200}


@pytest.mark.parametrize(
    "overrides",
    [
        {"environment": "staging"},
        {"environment": "production"},
        {"environment": "local", "session_cookie_secure": True},
        {"environment": "local", "api_docs_enabled": False},
    ],
)
def test_docs_are_not_served_in_public_or_production_like_settings(overrides):
    assert statuses(**overrides) == {404}


def test_operator_can_explicitly_enable_docs_on_a_secure_deployment():
    assert statuses(environment="local", session_cookie_secure=True, api_docs_enabled=True) == {200}
