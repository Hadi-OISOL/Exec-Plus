"""Use case: Manages reviewable dataset meaning and private user objectives.

What it does: Authorizes definition versions and detects stale context.
"""

from collections.abc import Callable
from contextlib import AbstractContextManager
from dataclasses import asdict, replace
from datetime import datetime, timezone
from typing import Any, cast
from uuid import UUID, uuid4

from execplus.application.ports import (
    ColumnarStore,
    FileParser,
    ObjectStorage,
    WorkspaceRepository,
)
from execplus.application.services.dataset_access import (
    dataset_access,
    require_full_access,
    scope_snapshot,
)
from execplus.application.validated_tables import revision_table
from execplus.domain.agent_memory import AgentMemory, validate_memory
from execplus.domain.dataset_access import DatasetAccess, denied
from execplus.domain.errors import ClarificationRequiredError
from execplus.domain.ingestion import AuditEvent, IngestionError, Upload, User
from execplus.domain.profiling import Revision, TableData
from execplus.domain.semantics import DatasetView, dataset_view
from execplus.domain.understanding import (
    DOMAINS,
    DataPreference,
    Understanding,
    apply_definition,
    infer_definition,
    questions,
    unit_suggestions,
    validate_definition,
)
from execplus.domain.user_profile import (
    UserProfile,
    lenient_answers,
    validate_answers,
    validate_resume_at,
    validate_text,
)

UnitOfWork = Callable[[], AbstractContextManager[WorkspaceRepository]]


def current_meaning(
    repo: WorkspaceRepository, revision: Revision, view: DatasetView
) -> DatasetView:
    record = repo.latest_understanding(revision.workspace_id, revision.dataset_id)
    if record is None:
        return view
    if record.revision_id != revision.id or record.state != "confirmed":
        raise ClarificationRequiredError(
            "Review and confirm Data understanding for this revision before calculating. "
            "You can still inspect the profile and original file."
        )
    source = {**view.sources[0], "understanding_id": str(record.id)}
    return replace(apply_definition(view, record.definition), sources=(source,))


class UnderstandingService:
    def __init__(
        self,
        unit_of_work: UnitOfWork,
        storage: ObjectStorage,
        parser: FileParser,
        columnar: ColumnarStore | None = None,
    ) -> None:
        self.uow = unit_of_work
        self.storage = storage
        self.parser = parser
        self.columnar = columnar

    def _snapshot(
        self,
        actor: User,
        workspace_id: UUID,
        dataset_id: UUID,
        upload_id: UUID,
        *,
        full: bool = False,
    ) -> tuple[Upload, Revision, TableData, DatasetAccess]:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            access = dataset_access(repo, actor, workspace_id, dataset_id)
            if full:
                access.require_full()
                member = repo.membership(workspace_id, actor.id)
                dataset = repo.dataset(workspace_id, dataset_id)
                if member.role not in {"owner", "admin"} and dataset.created_by != actor.id:
                    raise IngestionError(
                        "forbidden",
                        "The dataset creator or an owner/admin must review shared definitions.",
                        403,
                    )
            upload = repo.upload(workspace_id, dataset_id, upload_id)
            revision = repo.active_revision(workspace_id, dataset_id, upload_id)
        if revision is None:
            raise IngestionError("not_found", "Profile this upload first.", 404)
        if revision.source_checksum != upload.checksum:
            raise IngestionError(
                "lineage_mismatch", "The retained source no longer matches its revision.", 409
            )
        table = revision_table(self.storage, self.parser, self.columnar, upload, revision)
        return upload, revision, table, access

    def _recheck_snapshot(
        self,
        repo: WorkspaceRepository,
        actor: User,
        upload: Upload,
        revision: Revision,
        access: DatasetAccess,
    ) -> None:
        current = dataset_access(repo, actor, upload.workspace_id, upload.dataset_id)
        if current.reference() != access.reference():
            raise denied()
        retained = repo.upload(upload.workspace_id, upload.dataset_id, upload.id)
        active = repo.active_revision(upload.workspace_id, upload.dataset_id, upload.id)
        if retained != upload or active != revision:
            raise IngestionError(
                "definition_conflict", "The data changed. Reload before continuing.", 409
            )

    def overview(
        self, actor: User, workspace_id: UUID, dataset_id: UUID, upload_id: UUID
    ) -> dict[str, Any]:
        upload, revision, table, access = self._snapshot(actor, workspace_id, dataset_id, upload_id)
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._recheck_snapshot(repo, actor, upload, revision, access)
            member = repo.membership(workspace_id, actor.id)
            dataset = repo.dataset(workspace_id, dataset_id)
            saved = repo.latest_understanding(workspace_id, dataset_id)
            preference = repo.data_preference(workspace_id, dataset_id, actor.id)
            proposal = infer_definition(
                revision.profile, preference.domain_hint if preference else "auto"
            )
            definition = saved.definition if saved else proposal
            state = saved.state if saved else "inferred"
            if saved and saved.revision_id != revision.id:
                state = "needs_review"
                old_columns = {item["name"]: item for item in saved.definition["columns"]}
                definition = {
                    **saved.definition,
                    "columns": [
                        old_columns.get(item["name"], item) for item in proposal["columns"]
                    ],
                }
            if access.restricted:
                _, _, visible_profile, visible_definition = scope_snapshot(
                    table, dataset_view(revision.profile), revision.profile, definition, access
                )
                revision = replace(revision, profile=visible_profile)
                definition = visible_definition or infer_definition(visible_profile)
                proposal = infer_definition(visible_profile)
            paths = []
            for path in repo.join_paths(workspace_id):
                if dataset_id not in {path.left_dataset_id, path.right_dataset_id}:
                    continue
                try:
                    require_full_access(repo, actor, workspace_id, path.left_dataset_id)
                    require_full_access(repo, actor, workspace_id, path.right_dataset_id)
                except IngestionError as error:
                    if error.status not in {403, 404}:
                        raise
                    continue
                paths.append(path)
            allowed_paths = {str(path.id) for path in paths}
            definition = {
                **definition,
                "relationships": [
                    item
                    for item in definition.get("relationships", [])
                    if item["join_path_id"] in allowed_paths
                ],
            }
            return dict(
                revision_id=str(revision.id),
                column_types={
                    item["name"]: item["type"]
                    for item in cast(list[dict[str, Any]], revision.profile["columns"])
                },
                version=saved.version if saved else 0,
                state=state,
                definition=definition,
                proposal=proposal,
                relationship_options=[
                    dict(
                        id=str(path.id),
                        left_dataset_id=str(path.left_dataset_id),
                        left_column=path.left_column,
                        right_dataset_id=str(path.right_dataset_id),
                        right_column=path.right_column,
                        left_name=repo.dataset(workspace_id, path.left_dataset_id).name,
                        right_name=repo.dataset(workspace_id, path.right_dataset_id).name,
                    )
                    for path in (() if access.restricted else paths)
                    if dataset_id in {path.left_dataset_id, path.right_dataset_id}
                ],
                questions=questions(definition, revision.profile),
                unit_suggestions=unit_suggestions(definition),
                can_edit=not access.restricted
                and (member.role in {"owner", "admin"} or dataset.created_by == actor.id),
                preference=asdict(preference)
                if preference and not access.restricted
                else {"domain_hint": "auto", "goal": ""},
                history=[
                    dict(
                        id=str(item.id),
                        version=item.version,
                        state=item.state,
                        revision_id=str(item.revision_id),
                        created_by=str(item.created_by),
                        created_at=item.created_at.isoformat(),
                    )
                    for item in (
                        ()
                        if access.restricted
                        else repo.understanding_history(workspace_id, dataset_id)
                    )
                ],
            )

    def save(
        self,
        actor: User,
        workspace_id: UUID,
        dataset_id: UUID,
        upload_id: UUID,
        revision_id: UUID,
        expected_version: int,
        state: str,
        definition: dict[str, Any],
    ) -> Understanding:
        upload, revision, table, access = self._snapshot(
            actor, workspace_id, dataset_id, upload_id, full=True
        )
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            self._recheck_snapshot(repo, actor, upload, revision, access)
            member = repo.membership(workspace_id, actor.id)
            require_full_access(repo, actor, workspace_id, dataset_id)
            dataset = repo.dataset(workspace_id, dataset_id)
            if member.role not in {"owner", "admin"} and dataset.created_by != actor.id:
                raise IngestionError(
                    "forbidden",
                    "The dataset creator or an owner/admin must review shared definitions.",
                    403,
                )
            latest = repo.latest_understanding(workspace_id, dataset_id)
            if revision.id != revision_id or expected_version != (latest.version if latest else 0):
                raise IngestionError(
                    "definition_conflict",
                    "The data or definitions changed. Reload before saving.",
                    409,
                )
            validated = validate_definition(definition, table, revision.profile, state)
            for relationship in validated["relationships"]:
                path = repo.join_path(workspace_id, UUID(relationship["join_path_id"]))
                require_full_access(repo, actor, workspace_id, path.left_dataset_id)
                require_full_access(repo, actor, workspace_id, path.right_dataset_id)
                if dataset_id not in {path.left_dataset_id, path.right_dataset_id}:
                    raise IngestionError(
                        "not_found", "Relationship not found for this dataset.", 404
                    )
                key = path.left_column if dataset_id == path.left_dataset_id else path.right_column
                column = next(
                    (
                        item
                        for item in cast(list[dict[str, Any]], revision.profile["columns"])
                        if item["name"] == key
                    ),
                    None,
                )
                if relationship["state"] == "confirmed":
                    if column is None:
                        raise IngestionError(
                            "invalid_definition", "The relationship key is missing.", 422
                        )
                    unique_required = (
                        dataset_id == path.right_dataset_id
                        or relationship["cardinality"] == "one_to_one"
                    )
                    if column["missing"] or (
                        unique_required and column["distinct_count"] != table.row_count
                    ):
                        raise IngestionError(
                            "invalid_definition",
                            "Relationship keys do not match the declared cardinality.",
                            422,
                        )
            now = datetime.now(timezone.utc)
            record = Understanding(
                uuid4(),
                workspace_id,
                dataset_id,
                upload_id,
                revision.id,
                expected_version + 1,
                state,
                validated,
                actor.id,
                now,
            )
            repo.add(record)
            repo.add(
                AuditEvent(
                    uuid4(),
                    workspace_id,
                    actor.id,
                    f"understanding.{state}",
                    "understanding",
                    record.id,
                    now,
                )
            )
            return record

    def version(
        self, actor: User, workspace_id: UUID, dataset_id: UUID, understanding_id: UUID
    ) -> Understanding:
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            repo.membership(workspace_id, actor.id)
            require_full_access(repo, actor, workspace_id, dataset_id)
            repo.dataset(workspace_id, dataset_id)
            return repo.understanding(workspace_id, dataset_id, understanding_id)

    def preference(
        self, actor: User, workspace_id: UUID, dataset_id: UUID, domain_hint: str, goal: str
    ) -> DataPreference:
        if domain_hint not in DOMAINS or len(goal) > 500 or "\x00" in goal:
            raise IngestionError(
                "invalid_preference",
                "Choose a supported domain and a goal of up to 500 characters.",
                422,
            )
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            repo.membership(workspace_id, actor.id)
            dataset_access(repo, actor, workspace_id, dataset_id)
            repo.dataset(workspace_id, dataset_id)
            preference = DataPreference(
                workspace_id, dataset_id, actor.id, domain_hint, goal.strip()
            )
            repo.save_data_preference(preference)
            repo.add(
                AuditEvent(
                    uuid4(),
                    workspace_id,
                    actor.id,
                    "preference.updated",
                    "dataset",
                    dataset_id,
                    datetime.now(timezone.utc),
                )
            )
            return preference

    def profile(self, actor: User) -> UserProfile:
        with self.uow() as repo:
            return repo.user_profile(actor.id)

    def save_profile(
        self,
        actor: User,
        expected_version: int,
        preferred_name: str = "",
        answers: dict[str, Any] | None = None,
        status: str = "completed",
        *,
        forget: bool = False,
        resume_at: str | None = None,
    ) -> UserProfile:
        skipping = status == "skipped" and not forget
        if skipping:
            try:
                name = validate_text(preferred_name)
            except IngestionError:
                name = ""
            chosen = lenient_answers(answers)
        else:
            name, chosen = validate_text(preferred_name), validate_answers(answers or {})
        resume_at = validate_resume_at(resume_at) if status == "in_progress" else None
        with self.uow() as repo:
            repo.require_active_actor(actor.id)
            current = repo.user_profile(actor.id)
            if current.version != expected_version:
                if skipping and current.status != "pending":
                    return current
                if not skipping:
                    raise IngestionError(
                        "profile_conflict",
                        "Your profile changed in another tab. Reload it, then save again.",
                        409,
                    )
                name, chosen = name or current.preferred_name, {**current.answers, **chosen}
            now = datetime.now(timezone.utc)
            profile = UserProfile(
                actor.id,
                current.version + 1,
                name,
                chosen,
                None if forget or status != "completed" else now,
                None if forget or status != "skipped" else now,
                now,
                resume_at,
            )
            repo.save_user_profile(profile)
            if forget or status != "in_progress":
                repo.account_event(actor.id, f"profile.{'forgotten' if forget else status}", now)
            return profile

    def memory(self, actor: User, workspace_id: UUID) -> AgentMemory:
        with self.uow() as repo:
            repo.membership(workspace_id, actor.id)
            return repo.agent_memory(workspace_id, actor.id)

    def save_memory(
        self,
        actor: User,
        workspace_id: UUID,
        expected_version: int,
        role: str = "",
        focus: str = "",
        explanation_style: str = "concise",
        *,
        forget: bool = False,
    ) -> AgentMemory:
        role, focus, explanation_style = validate_memory(role, focus, explanation_style)
        with self.uow() as repo:
            repo.workspace(workspace_id, lock=True)
            repo.membership(workspace_id, actor.id)
            current = repo.agent_memory(workspace_id, actor.id)
            if current.version != expected_version:
                raise IngestionError(
                    "memory_conflict", "Your memory changed. Reload it before saving again.", 409
                )
            now = datetime.now(timezone.utc)
            memory = AgentMemory(
                workspace_id,
                actor.id,
                current.version + 1,
                role,
                focus,
                explanation_style,
                now,
            )
            repo.save_agent_memory(memory)
            repo.add(
                AuditEvent(
                    uuid4(),
                    workspace_id,
                    actor.id,
                    "agent_memory.forgotten" if forget else "agent_memory.updated",
                    "user",
                    actor.id,
                    now,
                )
            )
            return memory
