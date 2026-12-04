"""Use case: Provides password accounts and resumable private workspace setup.

What it does: Applies local identity, credential revocation, invitation proof and guide policies.
"""

import hashlib
import hmac
import secrets
from collections.abc import Callable
from dataclasses import asdict, replace
from datetime import datetime, timedelta, timezone
from typing import Any, Literal
from urllib.parse import urlencode
from uuid import UUID, uuid4

from execplus.application.account_ports import AccountRepository, AccountStore, PasswordHasher
from execplus.application.ports import EmailDelivery
from execplus.application.services.workspaces import checked_name, normalized_email
from execplus.domain.accounts import (
    GUIDE_ACTIONS,
    GUIDE_LABELS,
    GUIDE_STEPS,
    AccountSession,
    GuideProgress,
    LocalAccount,
    OutgoingEmail,
    account_text,
    authentication_failed,
    guide_choices,
    password_input,
)
from execplus.domain.ingestion import (
    AuditEvent,
    IngestionError,
    Membership,
    User,
    Workspace,
    require_manager,
)
from execplus.domain.profiling import UsageEvent


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


VerificationMode = Literal["off", "notice", "required"]
VERIFY_HOURS = 24
RESET_MINUTES = 30


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def verification_invalid() -> IngestionError:
    return IngestionError(
        "verification_invalid",
        "This verification link is incorrect, already used or expired. "
        "Sign in and ask for a new link.",
        400,
    )


def email_unavailable() -> IngestionError:
    return IngestionError(
        "email_unavailable",
        "We can't send email right now. Please try again later or contact support.",
        503,
    )


class AccountService:
    def __init__(
        self,
        store: AccountStore,
        passwords: PasswordHasher,
        *,
        registration_enabled: bool = True,
        clock: Callable[[], datetime] = utc_now,
        email: EmailDelivery | None = None,
        web_origin: str = "http://localhost:3000",
        verification: VerificationMode = "notice",
    ) -> None:
        self.store, self.passwords, self.registration_enabled, self.clock = (
            store,
            passwords,
            registration_enabled,
            clock,
        )
        self.email, self.web_origin, self.verification = (
            email,
            web_origin.rstrip("/"),
            verification,
        )

    @property
    def verification_mode(self) -> VerificationMode:
        return self.verification if self.email is not None else "off"

    def deliver(self, message: OutgoingEmail | None) -> None:
        if message is None:
            return
        try:
            if self.email is None:
                raise email_unavailable()
            self.email.send(message.recipient, message.subject, message.body, uuid4())
        except Exception:
            with self.store.transaction() as repo:
                repo.account_event(message.user_id, "email.delivery_failed", self.clock())
            raise email_unavailable() from None

    def deliver_quietly(self, message: OutgoingEmail | None) -> None:
        try:
            self.deliver(message)
        except Exception:
            return

    def _verification_email(
        self, repo: AccountRepository, actor: User, now: datetime
    ) -> OutgoingEmail:
        token = secrets.token_urlsafe(32)
        repo.set_email_verification(actor.id, digest(token), now + timedelta(hours=VERIFY_HOURS))
        repo.account_event(actor.id, "verification.issued", now)
        link = f"{self.web_origin}/verify?{urlencode({'token': token})}"
        return OutgoingEmail(
            actor.id,
            actor.email,
            "Confirm your email for Osalytix",
            f"Hello {actor.display_name or 'there'},\n\n"
            "Please confirm this email address for your Osalytix account:\n\n"
            f"{link}\n\n"
            f"The link works once and expires in {VERIFY_HOURS} hours. If you did not create "
            "an Osalytix account, you can ignore this email.\n\nThe Osalytix team\n",
        )

    def _rate(self, operation: str, identifier: str, peer: str) -> None:
        if not self.store.consume_auth_attempt(operation, identifier, peer, self.clock()):
            raise IngestionError(
                "authentication_rate_limit",
                "Too many attempts. Please wait a few minutes and try again.",
                429,
            )

    def register(
        self, email: str, password: str, display_name: str, workspace_name: str, peer: str
    ) -> OutgoingEmail | None:
        if not self.registration_enabled:
            raise IngestionError(
                "registration_unavailable",
                "New sign-ups are closed right now. Ask your administrator for an invitation.",
                403,
            )
        email, display_name, workspace_name = (
            normalized_email(account_text(email)),
            checked_name(account_text(display_name)),
            checked_name(account_text(workspace_name)),
        )
        password_input(password, new=True)
        self._rate("register", email, peer)
        password_hash = self.passwords.hash(password)
        now = self.clock()
        actor = User(uuid4(), email, display_name, now)
        workspace = Workspace(uuid4(), workspace_name, 3, now, now)
        with self.store.transaction() as repo:
            if not repo.new_user(actor):
                repo.account_event(None, "registration.unavailable", now)
                return None
            repo.add_local_account(LocalAccount(actor, password_hash, now, None))
            repo.add(workspace)
            repo.add(Membership(workspace.id, actor.id, "owner", now))
            repo.initialize_native_workspace_plan(workspace.id, actor.id, now)
            for action, kind, rid in (
                ("workspace.created", "workspace", workspace.id),
                ("membership.created", "user", actor.id),
            ):
                repo.add(AuditEvent(uuid4(), workspace.id, actor.id, action, kind, rid, now))
            for kind, quantity, rid in (
                ("seat_added", 1, actor.id),
                ("seat_limit", 3, workspace.id),
            ):
                repo.add(UsageEvent(uuid4(), workspace.id, actor.id, kind, quantity, rid, now))
            repo.account_event(actor.id, "registration.completed", now)
            if self.verification_mode == "off":
                return None
            return self._verification_email(repo, actor, now)

    def resend_verification(self, actor: User, peer: str) -> OutgoingEmail | None:
        if self.verification_mode == "off":
            raise email_unavailable()
        self._rate("verify_send", str(actor.id), peer)
        now = self.clock()
        with self.store.transaction() as repo:
            repo.require_active_actor(actor.id)
            account = repo.local_account(actor.id, lock=True)
            if account is None or account.email_verified_at is not None:
                return None
            return self._verification_email(repo, account.user, now)

    def verify_email(self, token: str, peer: str) -> None:
        token = account_text(token).strip()
        if not 20 <= len(token) <= 128:
            raise verification_invalid()
        hashed = digest(token)
        self._rate("verify", hashed, peer)
        now = self.clock()
        with self.store.transaction() as repo:
            found = repo.email_verification(hashed)
            account = repo.local_account(found[0], lock=True) if found else None
            if (
                found is None
                or account is None
                or account.disabled_at is not None
                or found[1] <= now
            ):
                raise verification_invalid()
            repo.set_email_verification(account.user.id, None, now)
            if account.email_verified_at is None:
                repo.update_local_account(replace(account, email_verified_at=now))
                repo.account_event(account.user.id, "email.verified", now)

    def require_verified(self, actor: User) -> None:
        if self.verification_mode != "required":
            return
        with self.store.transaction() as repo:
            account = repo.local_account(actor.id)
        if account is not None and account.email_verified_at is None:
            raise IngestionError(
                "email_not_verified",
                "Please confirm your email address to continue. Open the link we emailed you, "
                "or ask for a new one from your account.",
                403,
            )

    def request_password_reset(self, email: str, peer: str) -> OutgoingEmail | None:
        email = normalized_email(account_text(email))
        self._rate("reset_request", email, peer)
        if self.email is None:
            return None
        now = self.clock()
        code = secrets.token_urlsafe(16)
        with self.store.transaction() as repo:
            found = repo.account_by_email(email)
            if found is None:
                return None
            repo.lock_account_workspaces(found.user.id)
            account = repo.local_account(found.user.id, lock=True)
            if account is None or account.disabled_at is not None:
                return None
            repo.set_reset_code(
                account.user.id, digest(code), now + timedelta(minutes=RESET_MINUTES)
            )
            repo.account_event(account.user.id, "reset_code.emailed", now)
        link = f"{self.web_origin}/reset?{urlencode({'email': email, 'code': code})}"
        return OutgoingEmail(
            account.user.id,
            email,
            "Your Osalytix password reset code",
            f"Hello {account.user.display_name or 'there'},\n\n"
            "Someone asked to reset the password for your Osalytix account.\n\n"
            f"Your one-time code: {code}\n\nOr open this link: {link}\n\n"
            f"The code works once and expires in {RESET_MINUTES} minutes. Resetting signs you "
            "out everywhere else. If you did not ask for this, you can ignore this email; "
            "your password stays the same.\n\nThe Osalytix team\n",
        )

    def _session(self, repo: AccountRepository, actor: User, now: datetime) -> AccountSession:
        token, expires_at = secrets.token_urlsafe(32), now + timedelta(hours=8)
        repo.add_account_session(actor.id, digest(token), expires_at)
        repo.account_event(actor.id, "session.created", now)
        return AccountSession(token, expires_at, actor)

    def login(self, email: str, password: str, peer: str) -> AccountSession:
        email = normalized_email(account_text(email))
        password_input(password)
        self._rate("login", email, peer)
        with self.store.transaction() as repo:
            account = repo.account_by_email(email)
        valid = self.passwords.verify(password, account.password_hash if account else None)
        if not valid or account is None or account.disabled_at is not None:
            with self.store.transaction() as repo:
                repo.account_event(
                    account.user.id if account else None, "session.rejected", self.clock()
                )
            raise authentication_failed()
        with self.store.transaction() as repo:
            self._current(repo, account)
            return self._session(repo, account.user, self.clock())

    @staticmethod
    def _current(repo: AccountRepository, previous: LocalAccount) -> LocalAccount:
        current = repo.local_account(previous.user.id, lock=True)
        if (
            current is None
            or current.disabled_at is not None
            or not hmac.compare_digest(current.password_hash, previous.password_hash)
        ):
            raise authentication_failed()
        return current

    def _password_proof(
        self, actor: User, password: str, operation: str, peer: str
    ) -> LocalAccount:
        password_input(password)
        self._rate(operation, str(actor.id), peer)
        with self.store.transaction() as repo:
            account = repo.local_account(actor.id)
        valid = self.passwords.verify(password, account.password_hash if account else None)
        if not valid or account is None or account.disabled_at is not None:
            with self.store.transaction() as repo:
                repo.account_event(actor.id, "credential.rejected", self.clock())
            raise authentication_failed()
        return account

    def change_password(
        self, actor: User, current_password: str, new_password: str, peer: str
    ) -> AccountSession:
        password_input(new_password, new=True)
        account = self._password_proof(actor, current_password, "password", peer)
        digest, now = self.passwords.hash(new_password), self.clock()
        with self.store.transaction() as repo:
            repo.lock_account_workspaces(actor.id)
            self._current(repo, account)
            repo.update_local_account(
                replace(account, password_hash=digest, password_changed_at=now)
            )
            repo.revoke_account_credentials(actor.id, now)
            repo.set_reset_code(actor.id, None, now)
            repo.account_event(actor.id, "password.changed", now)
            return self._session(repo, actor, now)

    def disable(self, actor: User, password: str, confirmed: bool, peer: str) -> None:
        if confirmed is not True:
            raise IngestionError(
                "confirmation_required", "Confirm that you want to disable your account.", 422
            )
        account = self._password_proof(actor, password, "disable", peer)
        now = self.clock()
        with self.store.transaction() as repo:
            repo.lock_account_workspaces(actor.id)
            self._current(repo, account)
            repo.update_local_account(replace(account, disabled_at=now))
            repo.revoke_account_credentials(actor.id, now)
            repo.account_event(actor.id, "account.disabled", now)

    def recover(
        self, user_id: UUID, password: str, *, identity_checked: bool, reenable: bool = False
    ) -> None:
        if identity_checked is not True:
            raise IngestionError(
                "identity_check_required",
                "An authorized operator must first verify account control.",
                403,
            )
        password_input(password, new=True)
        digest, now = self.passwords.hash(password), self.clock()
        with self.store.transaction() as repo:
            repo.lock_account_workspaces(user_id)
            account = repo.local_account(user_id, lock=True)
            if account is None:
                raise IngestionError(
                    "account_unavailable", "This local password account is unavailable.", 404
                )
            repo.update_local_account(
                replace(
                    account,
                    password_hash=digest,
                    password_changed_at=now,
                    disabled_at=None if reenable else account.disabled_at,
                )
            )
            repo.revoke_account_credentials(user_id, now)
            repo.set_reset_code(user_id, None, now)
            repo.account_event(
                user_id, "account.recovered", now, "operator_checked_account_control"
            )
            if reenable and account.disabled_at is not None:
                repo.account_event(
                    user_id, "account.enabled", now, "operator_checked_account_control"
                )

    def issue_reset_code(self, user_id: UUID, *, identity_checked: bool) -> tuple[str, datetime]:
        if identity_checked is not True:
            raise IngestionError(
                "identity_check_required",
                "An authorized operator must first verify account control.",
                403,
            )
        code, now = secrets.token_urlsafe(16), self.clock()
        expires_at = now + timedelta(minutes=RESET_MINUTES)
        with self.store.transaction() as repo:
            account = repo.local_account(user_id, lock=True)
            if account is None or account.disabled_at is not None:
                raise IngestionError(
                    "account_unavailable", "This local password account is unavailable.", 404
                )
            repo.set_reset_code(user_id, digest(code), expires_at)
            repo.account_event(
                user_id, "reset_code.issued", now, "operator_checked_account_control"
            )
        return code, expires_at

    def reset_password(self, email: str, code: str, new_password: str, peer: str) -> None:
        email = normalized_email(account_text(email))
        password_input(new_password, new=True)
        self._rate("reset", email, peer)
        invalid = IngestionError(
            "reset_code_invalid", "This reset code is incorrect, used or expired.", 401
        )
        hashed_password, now = self.passwords.hash(new_password), self.clock()
        with self.store.transaction() as repo:
            account = repo.account_by_email(email)
            if account is None:
                raise invalid
            repo.lock_account_workspaces(account.user.id)
            account = repo.local_account(account.user.id, lock=True)
            stored = repo.reset_code(account.user.id) if account else None
            if (
                account is None
                or stored is None
                or account.disabled_at is not None
                or stored[1] <= now
                or not hmac.compare_digest(stored[0], digest(account_text(code)))
            ):
                raise invalid
            repo.update_local_account(
                replace(account, password_hash=hashed_password, password_changed_at=now)
            )
            repo.set_reset_code(account.user.id, None, now)
            repo.revoke_account_credentials(account.user.id, now)
            repo.account_event(account.user.id, "password.reset", now, "reset_code")

    def profile(self, actor: User) -> dict[str, Any]:
        with self.store.transaction() as repo:
            repo.require_active_actor(actor.id)
            account = repo.local_account(actor.id)
            kind = (
                "local_password"
                if account
                else ("external_google" if repo.is_self_service_account(actor.id) else "operator")
            )
            return {
                "user_id": str(actor.id),
                "kind": kind,
                "email_verified": kind == "external_google"
                or bool(account and account.email_verified_at),
                "email_verified_at": account.email_verified_at if account else None,
                "email_verification": self.verification_mode,
                "password_changed_at": account.password_changed_at if account else None,
            }

    def events(self, actor: User) -> tuple[dict[str, Any], ...]:
        with self.store.transaction() as repo:
            repo.require_active_actor(actor.id)
            return repo.account_events(actor.id)

    def approve_invitation(
        self, actor: User, wid: UUID, invitation_id: UUID, user_id: UUID, identity_checked: bool
    ) -> None:
        if identity_checked is not True:
            raise IngestionError(
                "identity_check_required",
                "Check the intended account with your teammate before approving it.",
                422,
            )
        now = self.clock()
        with self.store.transaction() as repo:
            repo.workspace(wid, lock=True)
            manager = repo.membership(wid, actor.id)
            require_manager(manager.role)
            invitation = repo.invitation(wid, invitation_id)
            if invitation.role == "admin" and manager.role != "owner":
                raise IngestionError(
                    "forbidden", "Only the owner can approve an admin invitation.", 403
                )
            if invitation.status != "pending" or invitation.expires_at <= now:
                raise IngestionError(
                    "invitation_unavailable", "This invitation is no longer pending.", 409
                )
            target = repo.user(user_id)
            if not repo.is_self_service_account(user_id) or target.email != invitation.email:
                raise IngestionError(
                    "account_unavailable",
                    "The intended account is unavailable for this invitation.",
                    404,
                )
            repo.require_active_actor(user_id)
            repo.approve_invitation_identity(invitation_id, user_id, actor.id, now)
            repo.add(
                AuditEvent(
                    uuid4(),
                    wid,
                    actor.id,
                    "invitation.identity_approved",
                    "invitation",
                    invitation_id,
                    now,
                )
            )

    def _guide(self, repo: AccountRepository, actor: User, wid: UUID) -> dict[str, Any]:
        repo.membership(wid, actor.id)
        progress = repo.onboarding_progress(wid, actor.id)
        actions = repo.onboarding_actions(wid, actor.id)
        value: dict[str, Any] = (
            asdict(progress)
            if progress
            else {
                "workspace_id": wid,
                "user_id": actor.id,
                "version": 0,
                "active_step": "data",
                "skipped_steps": (),
                "paused": False,
                "finished": False,
                "updated_at": None,
            }
        )
        value["steps"] = [
            {
                "id": step,
                "label": GUIDE_LABELS[step],
                "observed": step == "setup" or bool(GUIDE_ACTIONS.get(step, set()) & actions),
                "skipped": bool(progress and step in progress.skipped_steps),
            }
            for step in GUIDE_STEPS
        ]
        value["notice"] = (
            "This private guide records your place. Skipping or finishing does not "
            "perform an analysis or confirm data meanings."
        )
        return value

    def guide(self, actor: User, wid: UUID) -> dict[str, Any]:
        with self.store.transaction() as repo:
            repo.workspace(wid, lock=True)
            return self._guide(repo, actor, wid)

    def save_guide(
        self,
        actor: User,
        wid: UUID,
        expected_version: int,
        active_step: str,
        skipped_steps: list[str],
        paused: bool,
        finished: bool,
    ) -> dict[str, Any]:
        skipped = guide_choices(active_step, skipped_steps)
        if (
            type(expected_version) is not int
            or not 0 <= expected_version < 2147483647
            or type(paused) is not bool
            or type(finished) is not bool
        ):
            raise IngestionError(
                "invalid_guide", "Use the current guide version and available choices.", 422
            )
        with self.store.transaction() as repo:
            repo.workspace(wid, lock=True)
            current = self._guide(repo, actor, wid)
            if current["version"] != expected_version:
                raise IngestionError(
                    "guide_conflict", "Your guide changed. Reload before saving.", 409
                )
            if finished and any(
                not step["observed"] and step["id"] not in skipped for step in current["steps"]
            ):
                raise IngestionError(
                    "guide_unfinished",
                    "Complete or explicitly skip the remaining guide steps.",
                    422,
                )
            now = self.clock()
            progress = GuideProgress(
                wid, actor.id, expected_version + 1, active_step, skipped, paused, finished, now
            )
            repo.save_onboarding_progress(progress)
            repo.add(
                AuditEvent(uuid4(), wid, actor.id, "onboarding.updated", "user", actor.id, now)
            )
            return self._guide(repo, actor, wid)
