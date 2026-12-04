"""Use case: Proves every HTTP route keeps one tenant's data away from another.

What it does: Classifies all registered routes, fails when a new route is unclassified,
then calls every workspace, organization, staff and key route as a signed-out visitor,
as another workspace's owner and with the victim's real identifiers, asserting refusal
and that no victim marker appears in any response, against real PostgreSQL and MinIO.
"""

import os
import re
from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from execplus.bootstrap import build_runtime
from execplus.config import Settings
from execplus.main import create_app

GUARD = {"X-ExecPlus-Request": "1"}
VERBS = ("get", "post", "put", "patch", "delete")
SECRET_CELL = "alpha-private-row-7731"
SECRET_DATASET = "alpha-secret-dataset-5519"
SECRET_EMAIL = "alpha-owner@example.test"

PUBLIC = {
    ("GET", "/health/live"),
    ("GET", "/health/ready"),
    ("GET", "/plans/public"),
    ("GET", "/auth/options"),
    ("POST", "/auth/register"),
    ("POST", "/auth/login"),
    ("POST", "/auth/reset-password"),
    ("POST", "/auth/reset-password/request"),
    ("POST", "/auth/verify-email"),
    ("POST", "/auth/logout"),
    ("POST", "/auth/oauth/exchange"),
    ("GET", "/auth/google/config"),
    ("GET", "/auth/google/start"),
    ("GET", "/auth/google/callback"),
    ("GET", "/integrations/google/callback"),
    ("GET", "/connectors/{provider}/callback"),
}
EMBED = {
    ("GET", "/embed/{grant_id}/descriptor"),
    ("POST", "/embed/{grant_id}/exchange"),
    ("POST", "/embed/session/board"),
}
OWN_ACCOUNT = {
    ("POST", "/auth/verify-email/resend"),
    ("GET", "/auth/me"),
    ("GET", "/admin/access"),
    ("GET", "/auth/account"),
    ("GET", "/auth/account/events"),
    ("POST", "/auth/password"),
    ("POST", "/auth/disable"),
    ("GET", "/plans"),
    ("GET", "/samples"),
    ("GET", "/workspaces"),
    ("POST", "/workspaces"),
    ("GET", "/organizations"),
    ("POST", "/organizations"),
    ("GET", "/me/storage"),
    ("GET", "/me/profile"),
    ("PUT", "/me/profile"),
    ("DELETE", "/me/profile"),
    ("POST", "/integrations/google/connect"),
    ("GET", "/integrations/google/status"),
    ("DELETE", "/integrations/google"),
    ("GET", "/integrations/google/picker-token"),
    ("GET", "/integrations/google/spreadsheets/{spreadsheet_id}"),
    ("GET", "/connectors"),
    ("POST", "/connectors/{provider}/connect"),
    ("POST", "/connectors/{provider}/credentials"),
    ("GET", "/connectors/{provider}/status"),
    ("DELETE", "/connectors/{provider}"),
    ("GET", "/connectors/{provider}/sources"),
    ("POST", "/connectors/{provider}/preview"),
}
WORKSPACE = re.compile(r"^/workspaces/\{(workspace_id|wid)\}/")
ORGANIZATION = re.compile(r"^/organizations/\{organization_id\}/")
STAFF = re.compile(r"^/admin/(?!access$)")
API_KEY = re.compile(r"^/integration/v1/workspaces/\{workspace_id\}/")
REFUSED = {401, 403, 404, 405, 409, 413, 415, 422}
TEXT_HINTS = {"filename": "data.csv", "email": "probe@example.test", "name": "probe"}


def walk(routes: list[Any]) -> Iterator[APIRoute]:
    for route in routes:
        if isinstance(route, APIRoute):
            yield route
        elif hasattr(route, "original_router"):
            yield from walk(route.original_router.routes)


def operations(app: Any) -> list[tuple[str, str]]:
    return sorted(
        (method, route.path)
        for route in walk(app.routes)
        for method in route.methods
        if method != "HEAD"
    )


def classify(method: str, path: str) -> str | None:
    found = [
        name
        for name, matched in (
            ("public", (method, path) in PUBLIC),
            ("embed", (method, path) in EMBED),
            ("account", (method, path) in OWN_ACCOUNT),
            ("workspace", bool(WORKSPACE.match(path))),
            ("organization", bool(ORGANIZATION.match(path))),
            ("staff", bool(STAFF.match(path))),
            ("api_key", bool(API_KEY.match(path))),
        )
        if matched
    ]
    return found[0] if len(found) == 1 else None


def test_every_route_has_exactly_one_access_classification():
    app = create_app(Settings(_env_file=None, environment="test"))
    found = operations(app)
    assert len(found) > 250
    unclassified = [item for item in found if classify(*item) is None]
    assert unclassified == [], (
        "Classify each new route in test_tenant_isolation_sweep.py (PUBLIC, EMBED, "
        "OWN_ACCOUNT or a scoped prefix) so the isolation sweep covers it."
    )
    stale = (PUBLIC | EMBED | OWN_ACCOUNT) - set(found)
    assert stale == set()


@pytest.fixture
def tenants() -> Iterator[SimpleNamespace]:
    url = os.environ.get("EXECPLUS_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Set EXECPLUS_TEST_DATABASE_URL to run real PostgreSQL/MinIO integration tests")
    schema = "test_" + uuid4().hex
    admin = create_engine(url)
    with admin.begin() as connection:
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))
    scoped = url + ("&" if "?" in url else "?") + f"options=-csearch_path%3D{schema}"
    engine = create_engine(scoped)
    config = Config("alembic.ini")
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")
    engine.dispose()
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url=scoped,
        object_store_endpoint=os.getenv(
            "EXECPLUS_TEST_OBJECT_STORE_ENDPOINT", "http://localhost:9000"
        ),
        object_store_bucket="test-" + uuid4().hex,
        object_store_access_key=os.getenv("EXECPLUS_TEST_OBJECT_STORE_ACCESS_KEY", "execplus"),
        object_store_secret_key=os.getenv("EXECPLUS_TEST_OBJECT_STORE_SECRET_KEY", "change-me"),
    )
    runtime = build_runtime(settings)
    storage = runtime.service.storage
    storage.client.create_bucket(Bucket=settings.object_store_bucket)
    try:
        with TestClient(create_app(settings, runtime)) as client:
            yield SimpleNamespace(client=client, runtime=runtime)
    finally:
        for item in storage.client.list_objects_v2(Bucket=settings.object_store_bucket).get(
            "Contents", []
        ):
            storage.client.delete_object(Bucket=settings.object_store_bucket, Key=item["Key"])
        storage.client.delete_bucket(Bucket=settings.object_store_bucket)
        runtime.engine.dispose()
        with admin.begin() as connection:
            connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        admin.dispose()


def tenant(env: SimpleNamespace, email: str, dataset: str, cell: str) -> dict[str, Any]:
    token = env.runtime.identity.provision(email)
    headers = {"Authorization": f"Bearer {token}"}
    user = env.runtime.identity.authenticate(token)
    client = env.client

    def made(response: Any) -> Any:
        assert response.status_code in {200, 201}, response.text
        return response.json()["id"]

    wid = made(client.post("/workspaces", headers=headers, json={"name": dataset, "seat_limit": 3}))
    did = made(client.post(f"/workspaces/{wid}/datasets", headers=headers, json={"name": dataset}))
    uid = made(
        client.post(
            f"/workspaces/{wid}/datasets/{did}/uploads",
            params={"filename": f"{dataset}.csv"},
            headers={**headers, "Content-Type": "text/csv"},
            content=f"item,amount\n{cell},12\nsecond,30\n".encode(),
        )
    )
    base = f"/workspaces/{wid}/datasets/{did}/uploads/{uid}"
    thread = made(client.post(f"{base}/threads", headers=headers))
    organization = made(client.post("/organizations", headers=headers, json={"name": dataset}))
    ticket = client.post(
        f"/workspaces/{wid}/support-tickets",
        headers=headers,
        json={
            "subject": dataset,
            "description": cell,
            "feature": "upload",
            "category": "question",
        },
    )
    session = client.post(
        f"/workspaces/{wid}/upload-sessions",
        headers=headers,
        json={
            "filename": f"{dataset}.csv",
            "size_bytes": 10,
            "content_type": "text/csv",
            "dataset_id": did,
        },
    )
    ids = {
        "workspace_id": wid,
        "wid": wid,
        "dataset_id": did,
        "did": did,
        "upload_id": uid,
        "thread_id": thread,
        "organization_id": organization,
        "user_id": str(user.id),
    }
    assert ticket.status_code == 201, ticket.text
    assert session.status_code == 201, session.text
    ids["ticket_id"] = ticket.json()["ticket"]["id"]
    ids["session_id"] = session.json()["id"]
    return {"headers": headers, "ids": ids, "user": user}


def resolve(document: dict[str, Any], schema: dict[str, Any]) -> dict[str, Any]:
    while "$ref" in schema:
        schema = document["components"]["schemas"][schema["$ref"].rsplit("/", 1)[1]]
    return schema


def example(
    document: dict[str, Any], schema: dict[str, Any], name: str, ids: dict[str, str]
) -> Any:
    schema = resolve(document, schema)
    for choice in ("anyOf", "oneOf", "allOf"):
        if choice in schema:
            options = [item for item in schema[choice] if item.get("type") != "null"]
            return example(document, options[0], name, ids) if options else None
    if "enum" in schema:
        return schema["enum"][0]
    if "const" in schema:
        return schema["const"]
    kind = schema.get("type")
    if kind == "object" or "properties" in schema:
        properties = schema.get("properties", {})
        return {
            key: example(document, value, key, ids)
            for key, value in properties.items()
            if key in schema.get("required", ()) or key in ids
        }
    if kind == "array":
        item = example(document, schema.get("items", {}), name, ids)
        return [item] * max(int(schema.get("minItems", 1)), 1)
    if kind == "integer":
        return int(schema.get("minimum", 1))
    if kind == "number":
        return float(schema.get("minimum", 1))
    if kind == "boolean":
        return True
    if schema.get("format") == "uuid":
        return ids.get(name, str(uuid4()))
    if schema.get("format") == "date-time":
        return "2026-01-01T00:00:00Z"
    if schema.get("format") == "date":
        return "2026-01-01"
    return TEXT_HINTS.get(name) or "x" * max(int(schema.get("minLength", 1)), 1)


BODY_HINTS = {
    "/workspaces/{workspace_id}/support-tickets": {
        "subject": "Help",
        "description": "Please help",
        "feature": "upload",
        "category": "question",
    },
    "/workspaces/{workspace_id}/upload-sessions": {"content_type": "text/csv", "size_bytes": 10},
    "/workspaces/{workspace_id}/onboarding-progress": {"active_step": "setup"},
    "/workspaces/{workspace_id}/integrations/embeds": {"host_origin": "https://host.example"},
    "/workspaces/{workspace_id}/monitors/{monitor_id}/alerts": {"operator": ">", "threshold": "1"},
}
PATH_VALUES = {"format": "csv", "provider": "postgres", "key": "demo", "kind": "query"}


def request(
    document: dict[str, Any], method: str, path: str, ids: dict[str, str]
) -> tuple[str, dict[str, Any], Any]:
    operation = document["paths"][path][method.lower()]
    params: dict[str, Any] = {}
    concrete = path
    for parameter in operation.get("parameters", []):
        schema = parameter.get("schema", {})
        name = parameter["name"]
        if parameter["in"] == "path":
            value = (
                ids.get(name)
                or PATH_VALUES.get(name)
                or (str(uuid4()) if schema.get("format") == "uuid" else None)
                or example(document, schema, name, ids)
            )
            concrete = concrete.replace("{" + name + "}", str(value))
        elif parameter["in"] == "query" and parameter.get("required"):
            params[name] = example(document, schema, name, ids)
    body = operation.get("requestBody", {}).get("content", {}).get("application/json")
    payload = example(document, body["schema"], "", ids) if body else None
    if isinstance(payload, dict):
        payload.update(BODY_HINTS.get(path, {}))
    return concrete, params, payload


def call(env: SimpleNamespace, method: str, url: str, params: Any, payload: Any, headers: Any):
    if payload is None and method in {"POST", "PUT", "PATCH"}:
        return env.client.request(
            method,
            url,
            params=params,
            headers={**headers, "Content-Type": "text/csv"},
            content=b"item,amount\nattack,1\n",
            follow_redirects=False,
        )
    return env.client.request(
        method, url, params=params, json=payload, headers=headers, follow_redirects=False
    )


def leaked(response: Any) -> bool:
    return any(marker in response.text for marker in (SECRET_CELL, SECRET_DATASET, SECRET_EMAIL))


def test_cross_tenant_and_staff_sweep_refuses_every_scoped_route(tenants):
    env = tenants
    victim = tenant(env, SECRET_EMAIL, SECRET_DATASET, SECRET_CELL)
    attacker = tenant(env, "beta-owner@example.test", "beta-dataset", "beta-row")
    document = env.client.app.openapi()
    found = operations(env.client.app)
    failures: list[str] = []
    reached: list[str] = []
    checked = {"anonymous": 0, "foreign_workspace": 0, "own_workspace_foreign_ids": 0}

    def judge(label: str, method: str, path: str, response: Any) -> None:
        status = response.status_code
        if status not in REFUSED or leaked(response):
            failures.append(f"{label} {method} {path} -> {status} {response.text[:160]}")
        elif status in {413, 415, 422} and response.json().get("error", {}).get("code") not in {
            "invalid_request",
        }:
            reached.append(f"{label} {method} {path} -> {response.json()['error']['code']}")

    for method, path in found:
        group = classify(method, path)
        if group in {"public", None}:
            continue
        url, params, payload = request(document, method, path, victim["ids"])
        checked["anonymous"] += 1
        judge("anonymous", method, path, call(env, method, url, params, payload, GUARD))
        if group == "account":
            continue
        if group == "api_key":
            response = call(env, method, url, params, payload, attacker["headers"])
            judge("session-as-key", method, path, response)
            continue
        if group == "embed":
            continue
        checked["foreign_workspace"] += 1
        judge(
            "foreign",
            method,
            path,
            call(env, method, url, params, payload, {**attacker["headers"], **GUARD}),
        )
        if group == "staff":
            mixed = {**victim["ids"], "workspace_id": attacker["ids"]["workspace_id"]}
            mixed["wid"] = mixed["workspace_id"]
            url, params, payload = request(document, method, path, mixed)
            judge(
                "staff-own",
                method,
                path,
                call(env, method, url, params, payload, {**attacker["headers"], **GUARD}),
            )
            continue
        own = {
            **victim["ids"],
            "workspace_id": attacker["ids"]["workspace_id"],
            "wid": attacker["ids"]["wid"],
            "organization_id": attacker["ids"]["organization_id"],
        }
        foreign_parts = [name for name in re.findall(r"\{(\w+)\}", path) if name in victim["ids"]]
        foreign_body = payload is not None and any(
            name in str(payload) for name in ("dataset_id", "upload_id", "thread_id")
        )
        if group == "workspace" and (set(foreign_parts) - {"workspace_id", "wid"} or foreign_body):
            checked["own_workspace_foreign_ids"] += 1
            url, params, payload = request(document, method, path, own)
            judge(
                "own-ws-foreign-id",
                method,
                path,
                call(env, method, url, params, payload, {**attacker["headers"], **GUARD}),
            )
        if group == "organization":
            url, params, payload = request(document, method, path, own)
            response = call(env, method, url, params, payload, {**attacker["headers"], **GUARD})
            if leaked(response):
                failures.append(f"own-org {method} {path} leaked victim data")

    print("checked", checked, "reached-handler-422", len(reached))
    for line in failures:
        print("FAIL", line)
    for line in reached:
        print("reached", line)
    assert failures == []
    assert checked["foreign_workspace"] > 200

    ids = victim["ids"]
    headers = victim["headers"]
    base = f"/workspaces/{ids['workspace_id']}/datasets/{ids['dataset_id']}"
    dataset = env.client.get(base, headers=headers)
    assert dataset.status_code == 200 and dataset.json()["name"] == SECRET_DATASET
    content = env.client.get(f"{base}/uploads/{ids['upload_id']}/content", headers=headers)
    assert SECRET_CELL.encode() in content.content
    thread = env.client.get(
        f"/workspaces/{ids['workspace_id']}/threads/{ids['thread_id']}", headers=headers
    )
    assert thread.status_code == 200
    members = env.client.get(f"/workspaces/{ids['workspace_id']}/members", headers=headers)
    assert [UUID(row["user_id"]) for row in members.json()] == [victim["user"].id]
