"""Use case: Orchestrates authorized workspace and ingestion workflows.

What it does: Applies role, seat, tenant, retention, and audit policies through ports.
"""

import hashlib
import logging
import re
import shutil
import tempfile
import unicodedata
from collections.abc import Callable
from contextlib import AbstractContextManager
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from typing import BinaryIO
from uuid import UUID, uuid4

from execplus.application.plan_context import operation_id
from execplus.application.ports import (
    ColumnarConverter,
    ColumnarStore,
    FileParser,
    ObjectStorage,
    WorkspaceRepository,
)
from execplus.application.services.dataset_access import (
    dataset_access,
    require_full_access,
    require_workspace_access,
    scope_snapshot,
)
from execplus.application.services.plans import admit
from execplus.domain.audit import MANAGER_ACTIONS, SHARED_ACTIONS, audit_cursor, parse_audit_cursor
from execplus.domain.columnar import ColumnarConversion, ColumnarManifest
from execplus.domain.compute import QueryBudget
from execplus.domain.dataset_access import DatasetAccess, ScopedUploadMetadata, denied
from execplus.domain.ingestion import (
    MULTI_TABLE_FORMATS,
    AuditEvent,
    Dataset,
    FileStructure,
    IngestionError,
    Invitation,
    Membership,
    MemberView,
    Upload,
    User,
    Workspace,
    file_too_large,
    require_manager,
    require_seat_limit,
    stored_table,
    validate_filename,
)
from execplus.domain.profiling import (
    ALGORITHM,
    PROFILE_V6,
    Cleaning,
    Revision,
    TableData,
    UsageEvent,
    profile_for,
    reconstruct,
    transform,
)
from execplus.domain.samples import SAMPLES, sample_csv
from execplus.domain.sampling import label as sample_label
from execplus.domain.sampling import sample_positions
from execplus.domain.sampling import spec as sample_spec
from execplus.domain.semantics import dataset_view
from execplus.domain.upload_sessions import require_quota, require_reader_enabled

UnitOfWork = Callable[[], AbstractContextManager[WorkspaceRepository]]
logger = logging.getLogger(__name__)

CLEANING_SAMPLE_ROWS = 10_000
CLEANING_APPLY_ROWS = QueryBudget().input_rows
CLEANING_APPLY_CELLS = QueryBudget().input_cells


def normalized_email(value: str) -> str:
    value = value.strip().lower()
    if len(value) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
        raise IngestionError("invalid_email", "Enter a valid email address.", 422)
    return value


def checked_name(value: str) -> str:
    value = value.strip()
    if not value or len(value) > 100 or any(ord(char) < 32 for char in value):
        raise IngestionError(
            "invalid_name", "Use a name containing 1 to 100 printable characters.", 422
        )
    return value


class WorkspaceService:
    def __init__(
        self,
        unit_of_work: UnitOfWork,
        storage: ObjectStorage,
        parser: FileParser,
        max_upload_bytes: int = 500 * 1024 * 1024,
        user_storage_quota_bytes: int = 5 * 1024**3,
        *,
        columnar: ColumnarStore | None = None,
        converter: ColumnarConverter | None = None,
        workdir: str | None = None,
        exotic_readers_enabled: bool = True,
    ) -> None:
        self.exotic_readers_enabled = exotic_readers_enabled
        self.columnar = columnar
        self.converter = converter
        self.workdir = workdir
        self.uow = unit_of_work
        self.storage = storage
        self.parser = parser
        self.max_upload_bytes = max_upload_bytes
        self.user_storage_quota_bytes = user_storage_quota_bytes

    def storage_usage(
        self, repo: WorkspaceRepository, user_id: UUID, exclude: UUID | None = None
    ) -> tuple[int, int, int]:
        quota = repo.user_storage_quota(user_id)
        return (
            repo.user_stored_bytes(user_id),
            repo.user_reserved_bytes(user_id, exclude),
            self.user_storage_quota_bytes if quota is None else quota,
        )

    def check_storage(
        self, repo: WorkspaceRepository, user_id: UUID, size: int, exclude: UUID | None = None
    ) -> None:
        repo.lock_user_storage(user_id)
        stored, reserved, quota = self.storage_usage(repo, user_id, exclude)
        require_quota(stored + reserved, quota, size)

    def _authorize(
        self, repo: WorkspaceRepository, actor: User, workspace_id: UUID, *, manager: bool = False
    ) -> Membership:
        member = repo.membership(workspace_id, actor.id)
        if manager:
            require_manager(member.role)
        return member

    def _audit(
        self,
        repo: WorkspaceRepository,
        actor: User,
        workspace_id: UUID,
        action: str,
        resource_type: str,
        resource_id: UUID,
    ) -> None:
        repo.add(
            AuditEvent(
                uuid4(),
                workspace_id,
                actor.id,
                action,
                resource_type,
                resource_id,
                datetime.now(timezone.utc),
            )
        )
        kinds = {
            "membership.created": "seat_added",
            "membership.removed": "seat_removed",
            "upload.stored": "upload",
            "profile.created": "profile",
            "cleaning.applied": "cleaning",
            "revision.restored": "restore",
            "sample.imported": "sample",
        }
        if action in kinds:
            self._usage(repo, actor, workspace_id, kinds[action], 1, resource_id)

    def _usage(
        self,
        repo: WorkspaceRepository,
        actor: User,
        workspace_id: UUID,
        kind: str,
        quantity: int,
        resource_id: UUID,
    ) -> None:
        repo.add(
            UsageEvent(
                uuid4(),
                workspace_id,
                actor.id,
                kind,
                quantity,
                resource_id,
                datetime.now(timezone.utc),
            )
        )

    def list_workspaces(self, actor: User) -> tuple[Workspace, ...]:
        with self.uow() as repo:
            return repo.workspaces(actor.id)

    def create_workspace(self, actor: User, name: str, seat_limit: int) -> Workspace:
        require_seat_limit(seat_limit)
        now = datetime.now(timezone.utc)
        workspace = Workspace(uuid4(), checked_name(name), seat_limit, now, now)
        with self.uow() as repo:
            repo.require_active_actor(actor.id)
            repo.add(workspace)
            repo.add(Membership(workspace.id, actor.id, "owner", now))
            repo.initialize_native_workspace_plan(workspace.id, actor.id, now)
            self._audit(repo, actor, workspace.id, "workspace.created", "workspace", workspace.id)
            self._audit(repo, actor, workspace.id, "membership.created", "user", actor.id)
            self._usage(repo, actor, workspace.id, "seat_limit", seat_limit, workspace.id)
        return workspace

    def list_members(self, actor: User, workspace_id: UUID) -> tuple[MemberView, ...]:
        with self.uow() as repo:
            self._authorize(repo, actor, workspace_id)
            return tuple(
                MemberView(
                    item.workspace_id, item.user_id, item.role, repo.user(item.user_id).email
                )
                for item in repo.members(workspace_id)
            )

    def _occupied(self, repo: WorkspaceRepository, workspace_id: UUID) -> int:
        now = datetime.now(timezone.utc)
        return len(repo.members(workspace_id)) + sum(
            invitation.status == "pending" and invitation.expires_at > now
            for invitation in repo.invitations(workspace_id)
        )

    def set_seat_limit(self, actor: User, workspace_id: UUID, seat_limit: int) -> None:
        require_seat_limit(seat_limit)
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            member = self._authorize(repo, actor, workspace_id, manager=True)
            if member.role != "owner":
                raise IngestionError("forbidden", "Only the owner can change the seat limit.", 403)
            if self._occupied(repo, workspace_id) > seat_limit:
                raise IngestionError(
                    "seat_limit_reached", "Remove a member or revoke an invitation first.", 409
                )
            repo.check_plan_stock(
                workspace_id,
                "seats",
                max(0, seat_limit - self._occupied(repo, workspace_id)),
                datetime.now(timezone.utc),
            )
            repo.set_seat_limit(workspace_id, seat_limit)
            self._usage(repo, actor, workspace_id, "seat_limit", seat_limit, workspace_id)
            self._audit(
                repo, actor, workspace_id, "workspace.seats_changed", "workspace", workspace_id
            )

    def remove_member(self, actor: User, workspace_id: UUID, user_id: UUID) -> None:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            manager = self._authorize(repo, actor, workspace_id, manager=True)
            member = repo.membership(workspace_id, user_id)
            if member.role == "owner" or (member.role == "admin" and manager.role != "owner"):
                raise IngestionError(
                    "forbidden", "This membership cannot be removed by your role.", 403
                )
            repo.remove_member(workspace_id, user_id)
            self._audit(repo, actor, workspace_id, "membership.removed", "user", user_id)

    def list_invitations(self, actor: User, workspace_id: UUID) -> tuple[Invitation, ...]:
        with self.uow() as repo:
            self._authorize(repo, actor, workspace_id, manager=True)
            return repo.invitations(workspace_id)

    def invite(self, actor: User, workspace_id: UUID, email: str, role: str) -> Invitation:
        email = normalized_email(email)
        if role not in {"admin", "member"}:
            raise IngestionError("invalid_role", "Invite an admin or member.", 422)
        now = datetime.now(timezone.utc)
        with self.uow() as repo:
            workspace = repo.workspace(workspace_id, lock=True)
            manager = self._authorize(repo, actor, workspace_id, manager=True)
            if role == "admin" and manager.role != "owner":
                raise IngestionError("forbidden", "Only the owner can invite an admin.", 403)
            if any(
                repo.user(member.user_id).email == email for member in repo.members(workspace_id)
            ):
                raise IngestionError("already_member", "This person is already a member.", 409)
            if any(
                item.email == email and item.status == "pending" and item.expires_at > now
                for item in repo.invitations(workspace_id)
            ):
                raise IngestionError("already_invited", "An active invitation already exists.", 409)
            if self._occupied(repo, workspace_id) >= workspace.seat_limit:
                raise IngestionError(
                    "seat_limit_reached", "All seats are occupied or reserved by invitations.", 409
                )
            repo.check_plan_stock(workspace_id, "seats", 1, now)
            invitation = Invitation(
                uuid4(),
                workspace_id,
                email,
                role,
                "pending",
                now + timedelta(days=7),
                actor.id,
                now,
            )
            repo.add(invitation)
            self._audit(
                repo, actor, workspace_id, "invitation.created", "invitation", invitation.id
            )
        return invitation

    def accept_invitation(self, actor: User, workspace_id: UUID, invitation_id: UUID) -> Membership:
        with self.uow() as repo:
            workspace = repo.workspace(workspace_id, lock=True)
            repo.require_active_actor(actor.id)
            invitation = repo.invitation(workspace_id, invitation_id)
            if invitation.email != actor.email:
                raise IngestionError("not_found", "The invitation is unavailable.", 404)
            if not repo.invitation_identity_allowed(invitation_id, actor.id):
                raise IngestionError(
                    "identity_approval_required",
                    (
                        "Ask the workspace manager to check your account ID "
                        "and approve this invitation."
                    ),
                    403,
                )
            now = datetime.now(timezone.utc)
            if invitation.status != "pending" or invitation.expires_at <= now:
                raise IngestionError(
                    "invitation_unavailable",
                    "This invitation has expired or is no longer pending.",
                    409,
                )
            members = repo.members(workspace_id)
            if any(member.user_id == actor.id for member in members):
                raise IngestionError("already_member", "You are already a member.", 409)
            if len(members) >= workspace.seat_limit:
                raise IngestionError(
                    "seat_limit_reached", "The workspace has no available seats.", 409
                )
            repo.check_plan_stock(workspace_id, "seats", 0, now)
            member = Membership(workspace_id, actor.id, invitation.role, now)
            repo.add(member)
            repo.set_invitation_status(workspace_id, invitation_id, "accepted")
            self._audit(
                repo, actor, workspace_id, "invitation.accepted", "invitation", invitation_id
            )
            self._audit(repo, actor, workspace_id, "membership.created", "user", actor.id)
        return member

    def revoke_invitation(self, actor: User, workspace_id: UUID, invitation_id: UUID) -> None:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._authorize(repo, actor, workspace_id, manager=True)
            invitation = repo.invitation(workspace_id, invitation_id)
            if invitation.status != "pending":
                raise IngestionError(
                    "invitation_unavailable", "Only a pending invitation can be revoked.", 409
                )
            repo.set_invitation_status(workspace_id, invitation_id, "revoked")
            self._audit(
                repo, actor, workspace_id, "invitation.revoked", "invitation", invitation_id
            )

    def list_datasets(self, actor: User, workspace_id: UUID) -> tuple[Dataset, ...]:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._authorize(repo, actor, workspace_id)
            visible = []
            for item in repo.datasets(workspace_id):
                try:
                    dataset_access(repo, actor, workspace_id, item.id)
                except IngestionError as error:
                    if error.status != 404:
                        raise
                else:
                    visible.append(item)
            return tuple(visible)

    def get_dataset(self, actor: User, workspace_id: UUID, dataset_id: UUID) -> Dataset:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._authorize(repo, actor, workspace_id)
            dataset_access(repo, actor, workspace_id, dataset_id)
            return repo.dataset(workspace_id, dataset_id)

    def create_dataset(self, actor: User, workspace_id: UUID, name: str) -> Dataset:
        now = datetime.now(timezone.utc)
        dataset = Dataset(uuid4(), workspace_id, checked_name(name), actor.id, now, now)
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._authorize(repo, actor, workspace_id)
            repo.check_plan_stock(workspace_id, "datasets", 1, now)
            repo.add(dataset)
            self._audit(repo, actor, workspace_id, "dataset.created", "dataset", dataset.id)
        return dataset

    def rename_dataset(
        self, actor: User, workspace_id: UUID, dataset_id: UUID, name: str
    ) -> Dataset:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._authorize(repo, actor, workspace_id)
            require_full_access(repo, actor, workspace_id, dataset_id)
            dataset = repo.rename_dataset(workspace_id, dataset_id, checked_name(name))
            self._audit(repo, actor, workspace_id, "dataset.renamed", "dataset", dataset_id)
            return dataset

    def _listed_uploads(
        self, repo: WorkspaceRepository, workspace_id: UUID, dataset_id: UUID
    ) -> tuple[Upload, ...]:
        uploads = repo.uploads(workspace_id, dataset_id)
        feeds = repo.refresh_feeds(workspace_id, dataset_id)
        if not feeds:
            return uploads
        active = feeds[0].source["upload_id"]
        staged = {
            candidate.details.get(key)
            for candidate in repo.refresh_candidates(workspace_id, feeds[0].id)
            for key in ("input_upload_id", "output_upload_id")
            if candidate.status != "activated"
        }
        return tuple(
            sorted(
                (
                    upload
                    for upload in uploads
                    if str(upload.id) not in staged or str(upload.id) == active
                ),
                key=lambda upload: str(upload.id) != active,
            )
        )

    def _recheck_upload(
        self,
        repo: WorkspaceRepository,
        actor: User,
        upload: Upload,
        access: DatasetAccess,
        revision: Revision | None = None,
    ) -> None:
        current = dataset_access(repo, actor, upload.workspace_id, upload.dataset_id)
        if current.reference() != access.reference():
            raise denied()
        if repo.upload(upload.workspace_id, upload.dataset_id, upload.id) != upload:
            raise IngestionError("lineage_mismatch", "The retained source changed.", 409)
        if (
            revision is not None
            and repo.active_revision(upload.workspace_id, upload.dataset_id, upload.id) != revision
        ):
            raise IngestionError(
                "revision_conflict", "The active revision changed. Reload before continuing.", 409
            )

    def list_uploads(
        self, actor: User, workspace_id: UUID, dataset_id: UUID
    ) -> tuple[Upload | ScopedUploadMetadata, ...]:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            access = dataset_access(repo, actor, workspace_id, dataset_id)
            uploads = self._listed_uploads(repo, workspace_id, dataset_id)
            if not access.restricted:
                return uploads
            snapshots = tuple(
                (upload, repo.active_revision(workspace_id, dataset_id, upload.id))
                for upload in uploads
            )
        visible = tuple(
            self._visible_upload(upload, revision, access)
            for upload, revision in snapshots
            if revision is not None
        )
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            if (
                dataset_access(repo, actor, workspace_id, dataset_id).reference()
                != access.reference()
            ):
                raise denied()
            if self._listed_uploads(repo, workspace_id, dataset_id) != uploads:
                raise IngestionError(
                    "revision_conflict", "The sources changed. Reload the list.", 409
                )
            for upload, revision in snapshots:
                self._recheck_upload(repo, actor, upload, access, revision)
            return visible

    def get_upload(
        self, actor: User, workspace_id: UUID, dataset_id: UUID, upload_id: UUID
    ) -> Upload | ScopedUploadMetadata:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            access = dataset_access(repo, actor, workspace_id, dataset_id)
            upload = repo.upload(workspace_id, dataset_id, upload_id)
            if not access.restricted:
                return upload
            revision = repo.active_revision(workspace_id, dataset_id, upload_id)
            if revision is None:
                raise IngestionError("not_found", "The requested upload is unavailable.", 404)
        visible = self._visible_upload(upload, revision, access)
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._recheck_upload(repo, actor, upload, access, revision)
            return visible

    def _visible_upload(
        self, upload: Upload, revision: Revision, access: DatasetAccess
    ) -> ScopedUploadMetadata:
        table = reconstruct(self._table(upload), revision)
        table, _, _, _ = scope_snapshot(
            table, dataset_view(revision.profile), revision.profile, None, access
        )
        return ScopedUploadMetadata(
            upload.id,
            upload.workspace_id,
            upload.dataset_id,
            upload.filename,
            upload.content_type,
            upload.status,
            upload.format,
            len(table.rows),
            len(table.headers),
            upload.created_by,
            upload.created_at,
            upload.sample_id,
        )

    def upload(
        self,
        actor: User,
        workspace_id: UUID,
        dataset_id: UUID,
        filename: str,
        content_type: str,
        content: BinaryIO,
        *,
        _sample_dataset: Dataset | None = None,
        _sample_id: str | None = None,
        _publication_guard: Callable[[WorkspaceRepository, Upload, Revision], None] | None = None,
        _quota_session: UUID | None = None,
        table: str | None = None,
    ) -> Upload:
        with tempfile.TemporaryDirectory(prefix="execplus-ingest-", dir=self.workdir) as work:
            return self._upload(
                actor,
                workspace_id,
                dataset_id,
                filename,
                content_type,
                content,
                Path(work),
                _sample_dataset=_sample_dataset,
                _sample_id=_sample_id,
                _publication_guard=_publication_guard,
                _quota_session=_quota_session,
                table=table,
            )

    def _upload(
        self,
        actor: User,
        workspace_id: UUID,
        dataset_id: UUID,
        filename: str,
        content_type: str,
        content: BinaryIO,
        workdir: Path,
        *,
        _sample_dataset: Dataset | None,
        _sample_id: str | None,
        _publication_guard: Callable[[WorkspaceRepository, Upload, Revision], None] | None,
        _quota_session: UUID | None,
        table: str | None = None,
    ) -> Upload:
        require_reader_enabled(filename, self.exotic_readers_enabled)
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            membership = self._authorize(repo, actor, workspace_id)
            access = (
                require_full_access(repo, actor, workspace_id, dataset_id)
                if _sample_dataset is None
                else None
            )

        def reauthorize(repo: WorkspaceRepository) -> None:
            member = self._authorize(repo, actor, workspace_id)
            if member.created_at != membership.created_at:
                raise denied()
            if access is not None:
                current = require_full_access(repo, actor, workspace_id, dataset_id)
                if current.reference() != access.reference():
                    raise denied()

        content.seek(0, 2)
        size = content.tell()
        if size > self.max_upload_bytes:
            raise file_too_large(self.max_upload_bytes)
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            reauthorize(repo)
            repo.check_plan_stock(workspace_id, "file_bytes", size, datetime.now(timezone.utc))
            repo.check_plan_stock(workspace_id, "storage_bytes", size, datetime.now(timezone.utc))
            if _sample_dataset is not None:
                repo.check_plan_stock(workspace_id, "datasets", 1, datetime.now(timezone.utc))
            self.check_storage(repo, actor.id, size, _quota_session)
        content.seek(0)
        digest = hashlib.sha256()
        while chunk := content.read(65536):
            digest.update(chunk)
        content.seek(0)
        upload_id = uuid4()
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            reauthorize(repo)
            admit(
                repo,
                actor,
                workspace_id,
                "processing",
                operation_id("processing", upload_id, derived=f"upload:{dataset_id}"),
                {
                    "dataset": dataset_id,
                    "sha256": digest.hexdigest(),
                    "filename": filename,
                    "content_type": content_type,
                },
            )
        conversion: ColumnarConversion | None = None
        if self.converter is not None and self.columnar is not None and _sample_id is None:
            source = workdir / "source"
            with source.open("wb") as handle:
                shutil.copyfileobj(content, handle, 1024 * 1024)
            content.seek(0)
            conversion = self.converter.convert(source, validate_filename(filename), workdir, table)
            source.unlink()
            structure = FileStructure(
                conversion.format, conversion.rows, len(conversion.headers), 1
            )
        else:
            structure = self.parser.parse(content, filename, content_type)
        content.seek(0)
        key = f"workspaces/{workspace_id}/datasets/{dataset_id}/uploads/{upload_id}/original"
        upload = Upload(
            upload_id,
            workspace_id,
            dataset_id,
            unicodedata.normalize("NFKC", filename).strip(),
            content_type,
            size,
            key,
            digest.hexdigest(),
            "stored",
            structure.format,
            structure.row_count,
            structure.column_count,
            actor.id,
            datetime.now(timezone.utc),
            _sample_id,
        )
        if conversion is None:
            root = self._make_revision(
                actor,
                upload,
                self.parser.read_table(content, structure.format),
                [],
                None,
                algorithm=ALGORITHM if _sample_id else PROFILE_V6,
            )
        content.seek(0)
        attempted = False
        try:
            with self.uow() as repo:
                repo.workspace(workspace_id, lock=True)
                reauthorize(repo)
            attempted = True
            self.storage.put(upload, content)
            if conversion is not None and self.columnar is not None:
                manifest = ColumnarManifest(
                    self.columnar.put(upload, Path(conversion.parquet), conversion.sha256),
                    conversion.sha256,
                    conversion.size,
                    conversion.rows,
                    conversion.errors,
                )
                root = Revision(
                    uuid4(),
                    workspace_id,
                    dataset_id,
                    upload.id,
                    None,
                    PROFILE_V6,
                    upload.checksum,
                    conversion.sha256,
                    [],
                    {**conversion.profile, "columnar": manifest.record()},
                    actor.id,
                    datetime.now(timezone.utc),
                )
            with self.uow() as repo:
                repo.workspace(workspace_id, lock=True)
                reauthorize(repo)
                repo.check_plan_stock(workspace_id, "file_bytes", size, datetime.now(timezone.utc))
                repo.check_plan_stock(
                    workspace_id, "storage_bytes", size, datetime.now(timezone.utc)
                )
                self.check_storage(repo, actor.id, size, _quota_session)
                if _sample_dataset is not None:
                    repo.check_plan_stock(workspace_id, "datasets", 1, datetime.now(timezone.utc))
                    repo.add(_sample_dataset)
                    self._audit(repo, actor, workspace_id, "dataset.created", "dataset", dataset_id)
                repo.dataset(workspace_id, dataset_id)
                require_full_access(repo, actor, workspace_id, dataset_id)
                repo.add(upload)
                repo.add(root)
                repo.set_active_revision(root)
                self._audit(repo, actor, workspace_id, "profile.created", "revision", root.id)
                self._usage(repo, actor, workspace_id, "storage_bytes", size, upload.id)
                self._audit(repo, actor, workspace_id, "upload.stored", "upload", upload.id)
                if _sample_id is not None:
                    self._audit(repo, actor, workspace_id, "sample.imported", "upload", upload.id)
                if _publication_guard is not None:
                    _publication_guard(repo, upload, root)
        except Exception:
            if attempted:
                try:
                    retained = True
                    with self.uow() as repo:
                        repo.workspace(workspace_id, lock=True)
                        try:
                            repo.upload(workspace_id, dataset_id, upload.id)
                        except IngestionError as error:
                            if error.status != 404:
                                raise
                            retained = False
                    if not retained:
                        self.storage.delete(upload)
                        if conversion is not None and self.columnar is not None:
                            self.columnar.delete(upload)
                except Exception:
                    logger.error(
                        "upload_cleanup_failed workspace_id=%s upload_id=%s",
                        workspace_id,
                        upload.id,
                    )
            raise
        return upload

    def _stored_tables(
        self, actor: User, workspace_id: UUID, dataset_id: UUID, upload_id: UUID
    ) -> tuple[Upload, Dataset, bytes, tuple[tuple[str, int | None], ...], int]:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            access = require_full_access(repo, actor, workspace_id, dataset_id)
            upload = repo.upload(workspace_id, dataset_id, upload_id)
            dataset = repo.dataset(workspace_id, dataset_id)
        base, index = stored_table(upload.format)
        if self.converter is None or base not in MULTI_TABLE_FORMATS:
            return upload, dataset, b"", (), index
        content = self.storage.read(upload)
        with tempfile.TemporaryDirectory(prefix="execplus-sheets-", dir=self.workdir) as work:
            source = Path(work) / f"source.{base}"
            source.write_bytes(content)
            tables = self.converter.tables(source, source.name, Path(work))
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._recheck_upload(repo, actor, upload, access)
        return upload, dataset, content, tables, index

    def upload_sheets(
        self, actor: User, workspace_id: UUID, dataset_id: UUID, upload_id: UUID
    ) -> dict[str, object]:
        """List the sheets/tables of a stored spreadsheet and which one this upload imported."""
        _, _, _, tables, index = self._stored_tables(actor, workspace_id, dataset_id, upload_id)
        return {
            "sheets": [{"name": name, "rows": rows} for name, rows in tables],
            "imported": tables[index][0] if index < len(tables) else None,
        }

    def import_sheet(
        self, actor: User, workspace_id: UUID, dataset_id: UUID, upload_id: UUID, sheet: str
    ) -> Upload:
        """Import another sheet of a stored file as its own dataset without re-uploading."""
        if self.converter is None:
            raise IngestionError(
                "sheet_import_unavailable", "Importing other sheets is not enabled here.", 409
            )
        upload, dataset, content, tables, index = self._stored_tables(
            actor, workspace_id, dataset_id, upload_id
        )
        names = [name for name, _ in tables]
        if sheet not in names:
            raise IngestionError("unknown_sheet", "This file has no sheet with that name.", 404)
        if names.index(sheet) == index:
            raise IngestionError(
                "sheet_already_imported", "This sheet is already this dataset.", 409
            )
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self.check_storage(repo, actor.id, upload.size)
        target = self.create_dataset(actor, workspace_id, f"{dataset.name[:60]} - {sheet[:37]}")
        return self.upload(
            actor,
            workspace_id,
            target.id,
            upload.filename,
            upload.content_type,
            BytesIO(content),
            table=sheet,
        )

    def download(self, actor: User, workspace_id: UUID, dataset_id: UUID, upload_id: UUID) -> bytes:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            access = require_full_access(repo, actor, workspace_id, dataset_id)
            upload = repo.upload(workspace_id, dataset_id, upload_id)
        content = self.storage.read(upload)
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._recheck_upload(repo, actor, upload, access)
            self._audit(repo, actor, workspace_id, "upload.downloaded", "upload", upload_id)
            return content

    def audit_events(self, actor: User, workspace_id: UUID) -> tuple[AuditEvent, ...]:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._authorize(repo, actor, workspace_id, manager=True)
            require_workspace_access(repo, actor, workspace_id)
            return repo.visible_audit_events(
                workspace_id, actor.id, SHARED_ACTIONS + MANAGER_ACTIONS
            )

    def audit_history(
        self,
        actor: User,
        workspace_id: UUID,
        *,
        limit: int = 50,
        cursor: str | None = None,
        q: str = "",
        action: str = "",
        resource_type: str = "",
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> dict[str, object]:
        before = parse_audit_cursor(cursor)
        if type(limit) is not int or not 1 <= limit <= 100:
            raise IngestionError("invalid_audit_filter", "Choose a page size from 1 to 100.", 422)
        if any(
            len(value) > bound or any(ord(char) < 32 for char in value)
            for value, bound in ((q, 80), (action, 50), (resource_type, 30))
        ):
            raise IngestionError("invalid_audit_filter", "Use short audit metadata filters.", 422)
        if any(value is not None and value.tzinfo is None for value in (since, until)):
            raise IngestionError(
                "invalid_audit_filter", "Use dates with an explicit timezone.", 422
            )
        if since is not None and until is not None and since > until:
            raise IngestionError(
                "invalid_audit_filter", "The end date must follow the start date.", 422
            )
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            member = self._authorize(repo, actor, workspace_id)
            require_workspace_access(repo, actor, workspace_id)
            shared = SHARED_ACTIONS + (MANAGER_ACTIONS if member.role in {"owner", "admin"} else ())
            records = repo.visible_audit_events(
                workspace_id,
                actor.id,
                shared,
                limit=limit + 1,
                before=before,
                q=q.strip(),
                action=action.strip(),
                resource_type=resource_type.strip(),
                since=since,
                until=until,
            )
        page = records[:limit]
        next_cursor = (
            audit_cursor(page[-1].created_at, page[-1].id) if len(records) > limit else None
        )
        return {"events": page, "next_cursor": next_cursor, "limit": limit}

    def _make_revision(
        self,
        actor: User,
        upload: Upload,
        table: TableData,
        recipe: list[Cleaning],
        parent_id: UUID | None,
        *,
        algorithm: str = ALGORITHM,
    ) -> Revision:
        return Revision(
            uuid4(),
            upload.workspace_id,
            upload.dataset_id,
            upload.id,
            parent_id,
            algorithm,
            upload.checksum,
            table.checksum(),
            recipe,
            profile_for(table, algorithm),
            actor.id,
            datetime.now(timezone.utc),
        )

    def _table(self, upload: Upload) -> TableData:
        content = BytesIO(self.storage.read(upload))
        self.parser.parse(
            content, upload.filename, upload.content_type, stored_format=upload.format
        )
        return self.parser.read_table(content, upload.format)

    def _profile_snapshot(
        self,
        actor: User,
        workspace_id: UUID,
        dataset_id: UUID,
        upload_id: UUID,
        *,
        full: bool = False,
    ) -> tuple[Upload, Revision, DatasetAccess]:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            access = dataset_access(repo, actor, workspace_id, dataset_id)
            if full:
                access.require_full()
            upload = repo.upload(workspace_id, dataset_id, upload_id)
            active = repo.active_revision(workspace_id, dataset_id, upload_id)
            if active:
                return upload, active, access
        root = self._make_revision(actor, upload, self._table(upload), [], None)
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._recheck_upload(repo, actor, upload, access)
            active = repo.active_revision(workspace_id, dataset_id, upload_id)
            if active is None:
                repo.add(root)
                repo.set_active_revision(root)
                self._audit(repo, actor, workspace_id, "profile.created", "revision", root.id)
                active = root
            return upload, active, access

    def profile_upload(
        self, actor: User, workspace_id: UUID, dataset_id: UUID, upload_id: UUID
    ) -> Revision:
        upload, revision, access = self._profile_snapshot(
            actor, workspace_id, dataset_id, upload_id
        )
        visible = self._visible_revision(upload, revision, access)
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._recheck_upload(repo, actor, upload, access, revision)
            return visible

    def _visible_revision(
        self, upload: Upload, revision: Revision, access: DatasetAccess
    ) -> Revision:
        if not access.restricted:
            return revision
        table = reconstruct(self._table(upload), revision)
        table, _, visible, _ = scope_snapshot(
            table, dataset_view(revision.profile), revision.profile, None, access
        )
        return replace(
            revision,
            profile=visible,
            recipe=[],
            parent_id=None,
            source_checksum="",
            output_checksum=table.checksum(),
        )

    def revision_history(
        self, actor: User, workspace_id: UUID, dataset_id: UUID, upload_id: UUID
    ) -> tuple[Revision, ...]:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            access = dataset_access(repo, actor, workspace_id, dataset_id)
            repo.upload(workspace_id, dataset_id, upload_id)
            if not access.restricted:
                return repo.revisions(workspace_id, dataset_id, upload_id)
        return (self.profile_upload(actor, workspace_id, dataset_id, upload_id),)

    def clean(
        self,
        actor: User,
        workspace_id: UUID,
        dataset_id: UUID,
        upload_id: UUID,
        expected_revision_id: UUID,
        step: Cleaning,
        *,
        apply: bool = False,
    ) -> dict[str, object]:
        upload, active, access = self._profile_snapshot(
            actor, workspace_id, dataset_id, upload_id, full=True
        )
        if active.id != expected_revision_id:
            raise IngestionError(
                "revision_conflict",
                "The active revision changed. Reload the profile and preview again.",
                409,
            )
        if len(active.recipe) >= 20:
            raise IngestionError(
                "recipe_limit",
                "Restore an earlier revision before adding more than 20 cleaning steps.",
                422,
            )
        if active.source_checksum != upload.checksum:
            raise IngestionError(
                "lineage_mismatch", "The source checksum does not match this revision.", 409
            )
        try:
            source = reconstruct(self._table(upload), active)
        except IngestionError as error:
            if error.code != "large_dataset_step":
                raise
            if apply:
                raise IngestionError(
                    "large_dataset_step",
                    f"Cleaning can be applied to files up to {CLEANING_APPLY_ROWS:,} rows and "
                    f"{CLEANING_APPLY_CELLS:,} cells; this file has {upload.row_count:,} rows. "
                    "The preview shows a sample of what would change.",
                    422,
                ) from None
            return self._sampled_cleaning_preview(actor, upload, active, access, step)
        result = transform(source, step)
        revision = self._make_revision(
            actor,
            upload,
            result,
            [*active.recipe, step],
            active.id,
            algorithm=active.algorithm,
        )
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._recheck_upload(repo, actor, upload, access, active)
            if apply:
                repo.add(revision)
                repo.set_active_revision(revision)
                self._audit(repo, actor, workspace_id, "cleaning.applied", "revision", revision.id)
                self._audit(repo, actor, workspace_id, "profile.created", "revision", revision.id)
            return {
                "revision": revision,
                "headers": result.headers,
                "rows": result.rows[:10],
                "preview_limit": 10,
                "removed_rows": len(source.rows) - len(result.rows),
                "applied": apply,
            }

    def _sampled_cleaning_preview(
        self,
        actor: User,
        upload: Upload,
        active: Revision,
        access: DatasetAccess,
        step: Cleaning,
    ) -> dict[str, object]:
        positions = sample_positions(upload.row_count, CLEANING_SAMPLE_ROWS)
        source = self.parser.read_sample(
            BytesIO(self.storage.read(upload)), upload.format, positions, upload.row_count
        )
        for earlier in active.recipe:
            source = transform(source, earlier)
        result = transform(source, step)
        revision = self._make_revision(
            actor, upload, result, [*active.recipe, step], active.id, algorithm=active.algorithm
        )
        with self.uow() as repo:
            repo.workspace(upload.workspace_id, lock=True)
            self._recheck_upload(repo, actor, upload, access, active)
        return {
            "revision": revision,
            "headers": result.headers,
            "rows": result.rows[:10],
            "preview_limit": 10,
            "removed_rows": len(source.rows) - len(result.rows),
            "applied": False,
            "sample": {
                "spec": sample_spec(CLEANING_SAMPLE_ROWS),
                "rows": len(positions),
                "source_rows": upload.row_count,
                "label": sample_label(len(positions), upload.row_count),
                "apply_limit_rows": CLEANING_APPLY_ROWS,
            },
        }

    def restore(
        self,
        actor: User,
        workspace_id: UUID,
        dataset_id: UUID,
        upload_id: UUID,
        expected_revision_id: UUID,
        revision_id: UUID,
    ) -> Revision:
        upload, active, access = self._profile_snapshot(
            actor, workspace_id, dataset_id, upload_id, full=True
        )
        if active.id != expected_revision_id:
            raise IngestionError(
                "revision_conflict", "The active revision changed. Reload before restoring.", 409
            )
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._recheck_upload(repo, actor, upload, access, active)
            revision = repo.revision(workspace_id, dataset_id, upload_id, revision_id)
        if revision.source_checksum != upload.checksum:
            raise IngestionError(
                "lineage_mismatch", "The source checksum does not match this revision.", 409
            )
        reconstruct(self._table(upload), revision)
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._recheck_upload(repo, actor, upload, access, active)
            repo.set_active_revision(revision)
            self._audit(repo, actor, workspace_id, "revision.restored", "revision", revision.id)
            return revision

    def import_sample(self, actor: User, workspace_id: UUID, sample_id: str) -> Upload:
        content = sample_csv(sample_id)
        sample = next(item for item in SAMPLES if item["id"] == sample_id)
        now = datetime.now(timezone.utc)
        dataset = Dataset(uuid4(), workspace_id, str(sample["name"]) + " v1", actor.id, now, now)
        return self.upload(
            actor,
            workspace_id,
            dataset.id,
            sample_id + ".csv",
            "text/csv",
            BytesIO(content),
            _sample_dataset=dataset,
            _sample_id=sample_id,
        )

    def usage(self, actor: User, workspace_id: UUID) -> dict[str, object]:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._authorize(repo, actor, workspace_id, manager=True)
            require_workspace_access(repo, actor, workspace_id)
            return {
                **repo.usage_totals(workspace_id, datetime.now(timezone.utc)),
                "events": repo.usage_events(workspace_id),
            }
