"""Use case: Supplies database-backed opaque sessions for sign-in.

What it does: Authenticates expiring sessions by hash; the local variant is limited to local/test.
"""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from sqlalchemy import Engine, delete, select
from sqlalchemy.dialects.postgresql import insert

from execplus.application.services.workspaces import normalized_email
from execplus.domain.ingestion import IngestionError, User
from execplus.infrastructure.persistence.schema import (
    external_identities,
    local_accounts,
    sessions,
    users,
)


class DatabaseSessionIdentity:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def authenticate(self, token: str) -> User:
        if len(token) < 32 or len(token) > 256:
            raise IngestionError("unauthenticated", "Please sign in to continue.", 401)
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        with self.engine.connect() as connection:
            row = (
                connection.execute(
                    select(users)
                    .join(sessions)
                    .outerjoin(local_accounts, local_accounts.c.user_id == users.c.id)
                    .outerjoin(external_identities, external_identities.c.user_id == users.c.id)
                    .where(
                        sessions.c.token_hash == token_hash,
                        sessions.c.expires_at > datetime.now(timezone.utc),
                        local_accounts.c.disabled_at.is_(None),
                        external_identities.c.disabled_at.is_(None),
                    )
                )
                .mappings()
                .first()
            )
        if row is None:
            raise IngestionError(
                "unauthenticated", "Your session has ended. Please sign in again.", 401
            )
        return User(**row)

    def revoke(self, token: str) -> None:
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        with self.engine.begin() as connection:
            connection.execute(delete(sessions).where(sessions.c.token_hash == token_hash))

    def provision(self, email: str, display_name: str = "") -> str:
        email = normalized_email(email)
        now = datetime.now(timezone.utc)
        token = secrets.token_urlsafe(32)
        with self.engine.begin() as connection:
            user_id = connection.execute(
                select(users.c.id).where(users.c.email == email)
            ).scalar_one_or_none()
            if user_id is None:
                connection.execute(
                    insert(users)
                    .values(
                        id=uuid4(),
                        email=email,
                        display_name=display_name.strip()[:100],
                        created_at=now,
                    )
                    .on_conflict_do_nothing(index_elements=["email"])
                )
                user_id = connection.execute(
                    select(users.c.id).where(users.c.email == email)
                ).scalar_one()
            if (
                connection.execute(
                    select(local_accounts.c.user_id).where(local_accounts.c.user_id == user_id)
                ).scalar_one_or_none()
                is not None
            ):
                raise IngestionError(
                    "native_account_requires_password",
                    "This account requires password sign-in or authorized operator "
                    "recovery by account ID.",
                    403,
                )
            if (
                connection.execute(
                    select(external_identities.c.user_id).where(
                        external_identities.c.user_id == user_id
                    )
                ).first()
                is not None
            ):
                raise IngestionError(
                    "external_identity_requires_google",
                    "Use this account's existing sign-in method.",
                    403,
                )
            connection.execute(
                sessions.insert().values(
                    token_hash=hashlib.sha256(token.encode()).hexdigest(),
                    user_id=user_id,
                    expires_at=now + timedelta(hours=8),
                )
            )
        return token


class LocalSessionIdentity(DatabaseSessionIdentity):
    def __init__(self, engine: Engine, environment: str) -> None:
        if environment not in {"local", "test"}:
            raise ValueError("Local session identity is available only in local/test environments")
        super().__init__(engine)
