"""Use case: Composes provider implementations from validated settings.

What it does: Selects disabled, local, or hosted model adapters at the application edge.
"""

import tempfile
from dataclasses import dataclass, field
from functools import cached_property
from pathlib import Path
from typing import Literal

import boto3
from botocore.config import Config
from sqlalchemy import Engine, create_engine
from sqlalchemy.engine import make_url

from execplus import __version__
from execplus.application.connector_ports import Connector
from execplus.application.ports import IdentityProvider, LanguageModel
from execplus.application.services.access_policies import AccessPolicyService
from execplus.application.services.accounts import AccountService
from execplus.application.services.activation import ActivationService
from execplus.application.services.analytics import AnalyticsService
from execplus.application.services.answers import AnswerAssembler
from execplus.application.services.artifacts import ArtifactService
from execplus.application.services.auto_dashboards import AutoDashboardService
from execplus.application.services.catalog import CatalogService
from execplus.application.services.company_consolidation import CompanyConsolidationService
from execplus.application.services.compute import ComputeBroker, ComputeEngine
from execplus.application.services.connectors import ConnectorService
from execplus.application.services.consolidation_exports import ConsolidationExportService
from execplus.application.services.data_brief import DataBriefService
from execplus.application.services.decision_analysis import DecisionAnalysisService
from execplus.application.services.document_answers import DocumentAnswerService
from execplus.application.services.forecasts import ForecastService
from execplus.application.services.google_access import GoogleAccessService
from execplus.application.services.health import HealthService
from execplus.application.services.incidents import IncidentService
from execplus.application.services.integration_access import IntegrationAccessService
from execplus.application.services.intent_router import IntentRouterService
from execplus.application.services.jobs import JobService
from execplus.application.services.joins import JoinService
from execplus.application.services.knowledge import KnowledgeService
from execplus.application.services.monitoring import MonitoringService
from execplus.application.services.operations import OperationsService
from execplus.application.services.patterns import PatternService
from execplus.application.services.pdf_exports import PdfExportService
from execplus.application.services.plans import PlanService
from execplus.application.services.product_usage import ProductUsageService
from execplus.application.services.refresh import RefreshService
from execplus.application.services.reports import ReportService
from execplus.application.services.response_synthesis import ResponseSynthesisService
from execplus.application.services.result_exports import ResultExportService
from execplus.application.services.saved_items import SavedItemService
from execplus.application.services.source_imports import SourceImportService
from execplus.application.services.studies import OrganizationService, StudyService
from execplus.application.services.summaries import SummaryService
from execplus.application.services.threads import ThreadService
from execplus.application.services.understanding import UnderstandingService
from execplus.application.services.upload_sessions import UploadSessionService
from execplus.application.services.usage_metering import UsageMeteringService
from execplus.application.services.webhooks import WebhookService
from execplus.application.services.workspaces import WorkspaceService
from execplus.config import Settings
from execplus.domain.compute import (
    ColumnarBudget,
    ComputeCapabilities,
    ComputeOperation,
    QueryBudget,
)
from execplus.infrastructure.allocation.cp_sat import CpSatAllocationSolver
from execplus.infrastructure.columnar.converter import DuckDBColumnarConverter
from execplus.infrastructure.columnar.store import S3ColumnarStore
from execplus.infrastructure.connectors.base import HostPolicy
from execplus.infrastructure.connectors.bigquery import BigQueryConnector
from execplus.infrastructure.connectors.database import (
    MySqlConnector,
    PostgresConnector,
    SqlServerConnector,
)
from execplus.infrastructure.connectors.odoo import OdooConnector
from execplus.infrastructure.connectors.quickbooks import QuickBooksConnector
from execplus.infrastructure.connectors.xero import XeroConnector
from execplus.infrastructure.connectors.zoho import ZohoBooksConnector
from execplus.infrastructure.email import DisabledEmailDelivery, SMTPEmailDelivery
from execplus.infrastructure.exports.portable import PortableRenderer
from execplus.infrastructure.exports.reportlab_pdf import ReportLabPdfRenderer
from execplus.infrastructure.file_parser import StructuredFileParser
from execplus.infrastructure.google import HttpGoogleGateway
from execplus.infrastructure.identity import DatabaseSessionIdentity, LocalSessionIdentity
from execplus.infrastructure.integrations.webhook_http import PinnedWebhookTransport
from execplus.infrastructure.knowledge import ReferenceHybridRanker
from execplus.infrastructure.models.disabled import DisabledLanguageModel
from execplus.infrastructure.models.openai_compatible import OpenAICompatibleLanguageModel
from execplus.infrastructure.object_storage import S3ObjectStorage
from execplus.infrastructure.passwords import ScryptPasswords
from execplus.infrastructure.persistence.accounts import SQLAccountStore
from execplus.infrastructure.persistence.connector_connections import SqlConnectorConnections
from execplus.infrastructure.persistence.consolidations import SQLConsolidationStore
from execplus.infrastructure.persistence.google_connections import SqlGoogleConnections
from execplus.infrastructure.persistence.incidents import SQLIncidentStore
from execplus.infrastructure.persistence.integrations import SQLIntegrationStore
from execplus.infrastructure.persistence.oauth_state import SqlOAuthState
from execplus.infrastructure.persistence.repository import SQLUnitOfWork
from execplus.infrastructure.persistence.usage_metering import SQLUsageUnitOfWork
from execplus.infrastructure.query.duckdb_executor import DuckDBQueryExecutor
from execplus.infrastructure.readiness import DatabaseProbe, StorageProbe
from execplus.infrastructure.release_gate import require_production_evidence
from execplus.infrastructure.sources.postgres import controlled_extractor
from execplus.infrastructure.statistics.prediction import NumpyPredictionTrainer
from execplus.infrastructure.statistics.scipy_patterns import ScipyPatternStatistics
from execplus.infrastructure.token_vault import FernetTokenVault


def build_language_model(
    settings: Settings,
    max_output_tokens: int | None = None,
    timeout_seconds: float = 60.0,
    metering: UsageMeteringService | None = None,
) -> LanguageModel:
    if settings.llm_mode == "disabled":
        return DisabledLanguageModel()
    return OpenAICompatibleLanguageModel(
        base_url=settings.llm_base_url,
        api_key=settings.llm_api_key,
        small_model=settings.llm_small_model,
        large_model=settings.llm_large_model,
        provider_name=settings.llm_mode,
        timeout_seconds=timeout_seconds,
        max_output_tokens=max_output_tokens or settings.llm_max_output_tokens,
        reasoning_effort=settings.llm_reasoning_effort,
        json_mode=settings.llm_json_mode,
        metering=metering,
    )


def build_selection_model(
    settings: Settings, metering: UsageMeteringService | None = None
) -> LanguageModel | None:
    if not settings.llm_selection_model:
        return None
    return OpenAICompatibleLanguageModel(
        base_url=settings.llm_selection_base_url,
        api_key=settings.llm_selection_api_key,
        small_model=settings.llm_selection_model,
        large_model=settings.llm_selection_model,
        provider_name="selection",
        max_output_tokens=512,
        reasoning_effort="none",
        json_mode=True,
        timeout_seconds=20,
        max_attempts=1,
        metering=metering,
    )


def build_connectors(settings: Settings) -> dict[str, Connector]:
    policy = HostPolicy(settings.private_hosts_allowed)
    found: dict[str, Connector] = {}
    if settings.quickbooks_client_id.strip():
        found["quickbooks"] = QuickBooksConnector(
            settings.quickbooks_client_id,
            settings.quickbooks_client_secret,
            settings.quickbooks_environment,
        )
    if settings.xero_client_id.strip():
        found["xero"] = XeroConnector(
            settings.xero_client_id, settings.xero_client_secret, settings.xero_scopes
        )
    if settings.zoho_client_id.strip():
        found["zoho_books"] = ZohoBooksConnector(
            settings.zoho_client_id, settings.zoho_client_secret, settings.zoho_data_center
        )
    if settings.bigquery_enabled and settings.google_enabled:
        found["bigquery"] = BigQueryConnector(
            settings.google_client_id,
            settings.google_client_secret,
            settings.google_auth_url,
            settings.google_token_url,
            settings.google_revoke_url,
        )
    if settings.odoo_enabled:
        found["odoo"] = OdooConnector(policy)
    if settings.database_connector_enabled:
        own = make_url(settings.database_url)
        found["postgresql"] = PostgresConnector(
            policy, (own.host or "localhost", own.port or 5432, own.database or "")
        )
    if settings.mysql_connector_enabled:
        found["mysql"] = MySqlConnector(policy)
    if settings.mssql_connector_enabled:
        found["sqlserver"] = SqlServerConnector(policy)
    return found


def build_runtime(settings: Settings) -> "Runtime":
    if settings.environment == "production":
        require_production_evidence(settings.production_evidence_path)
    engine = create_engine(
        settings.database_url, pool_pre_ping=True, connect_args={"connect_timeout": 3}
    )
    client = boto3.client(
        "s3",
        endpoint_url=settings.object_store_endpoint,
        aws_access_key_id=settings.object_store_access_key,
        aws_secret_access_key=settings.object_store_secret_key,
        region_name="us-east-1",
        config=Config(connect_timeout=3, read_timeout=5, retries={"max_attempts": 1}),
    )
    storage = S3ObjectStorage(client, settings.object_store_bucket)
    identity: DatabaseSessionIdentity = (
        DatabaseSessionIdentity(engine)
        if settings.google_enabled and settings.environment not in {"local", "test"}
        else LocalSessionIdentity(engine, settings.environment)
    )
    parser = StructuredFileParser(
        settings.max_upload_bytes,
        formula_cells=settings.formula_cells,
        extension_directory=Path(settings.duckdb_extension_directory),
    )
    columnar = S3ColumnarStore(
        client,
        settings.object_store_bucket,
        Path(
            settings.columnar_cache_directory
            or Path(tempfile.gettempdir()) / "execplus-columnar-cache"
        ),
        settings.columnar_cache_bytes,
    )
    budget = QueryBudget(
        timeout_seconds=settings.query_timeout_seconds,
        memory_limit_mb=settings.query_memory_limit_mb,
        threads=settings.query_threads,
        input_rows=settings.query_input_rows,
        input_cells=settings.query_input_cells,
        result_rows=settings.query_result_rows,
        concurrent_queries=settings.query_concurrent_limit,
        workspace_concurrent_queries=settings.query_workspace_concurrent_limit,
        queue_seconds=settings.query_queue_seconds,
    )
    executor = ComputeBroker(
        {
            "duckdb": ComputeEngine(
                ComputeCapabilities("duckdb", frozenset(ComputeOperation), budget),
                DuckDBQueryExecutor(
                    budget.timeout_seconds,
                    budget.memory_limit_mb,
                    budget=budget,
                    columnar=ColumnarBudget(
                        input_rows=settings.columnar_max_rows,
                        timeout_seconds=settings.columnar_query_timeout_seconds,
                        memory_limit_mb=settings.columnar_query_memory_mb,
                        threads=settings.columnar_query_threads,
                        spill_limit_mb=settings.columnar_spill_mb,
                        spill_directory=str(
                            Path(settings.columnar_work_directory or tempfile.gettempdir())
                            / "execplus-query-spill"
                        ),
                    ),
                ),
            )
        },
        "duckdb",
    )
    analytics = AnalyticsService(
        SQLUnitOfWork(engine),
        storage,
        parser,
        executor,
        AnswerAssembler(),
        settings.query_row_limit,
        columnar,
    )
    usage_metering = UsageMeteringService(SQLUsageUnitOfWork(engine))
    model = build_language_model(settings, metering=usage_metering)
    selector = build_selection_model(settings, metering=usage_metering)
    knowledge = KnowledgeService(
        SQLUnitOfWork(engine),
        storage,
        ReferenceHybridRanker(expand_terms=settings.agent_retrieval_expansion_enabled),
    )
    intent_router = IntentRouterService(
        model,
        analytics,
        selector,
        DocumentAnswerService(knowledge, model),
        interpretation_enabled=settings.llm_mode != "disabled",
        context_enabled=settings.agent_context_enabled,
        orchestration_enabled=settings.agent_orchestration_enabled,
        review_model_enabled=settings.agent_review_model_enabled
        and settings.llm_mode != "disabled",
        patterns=PatternService(SQLUnitOfWork(engine), analytics, ScipyPatternStatistics()),
    )
    uploads = WorkspaceService(
        SQLUnitOfWork(engine),
        storage,
        parser,
        settings.max_upload_bytes,
        settings.user_storage_quota_bytes,
        columnar=columnar if settings.columnar_ingest_enabled else None,
        converter=DuckDBColumnarConverter(
            extension_directory=Path(settings.duckdb_extension_directory),
            formula_cells=settings.formula_cells,
            memory_limit_mb=settings.columnar_ingest_memory_mb,
            threads=settings.columnar_ingest_threads,
            spill_limit_mb=settings.columnar_spill_mb,
            max_rows=settings.columnar_max_rows,
            exotic_readers_enabled=settings.exotic_readers_enabled,
        )
        if settings.columnar_ingest_enabled
        else None,
        workdir=settings.columnar_work_directory or None,
        exotic_readers_enabled=settings.exotic_readers_enabled,
    )
    refresh = RefreshService(SQLUnitOfWork(engine), uploads, analytics)
    threads = ThreadService(
        SQLUnitOfWork(engine),
        intent_router,
        response_synthesis=(
            ResponseSynthesisService(model if settings.llm_mode != "disabled" else None)
            if settings.agent_synthesis_enabled
            else None
        ),
    )
    pdf_exports = PdfExportService(SQLUnitOfWork(engine), threads, ReportLabPdfRenderer())
    threads.pdf_exports = pdf_exports
    intent_router.report_exports_enabled = True
    operations = OperationsService(SQLUnitOfWork(engine))
    vault = (
        FernetTokenVault(settings.token_encryption_key)
        if settings.google_enabled or settings.enabled_connectors
        else None
    )
    connector_set = build_connectors(settings)
    connectors = (
        ConnectorService(
            connector_set,
            vault,
            SqlConnectorConnections(engine),
            uploads,
            SQLUnitOfWork(engine),
            oauth=SqlOAuthState(engine),
            public_api_url=settings.public_api_url,
            web_origin=settings.web_origin,
            max_rows=settings.connector_max_rows,
            database_max_rows=settings.database_connector_max_rows,
        )
        if connector_set and vault
        else None
    )
    google_access = (
        GoogleAccessService(
            HttpGoogleGateway(
                settings.google_client_id,
                settings.google_client_secret,
                settings.google_auth_url,
                settings.google_token_url,
                settings.google_revoke_url,
                settings.google_sheets_url,
            ),
            vault,
            SqlGoogleConnections(engine),
            identity,
            uploads,
            SQLUnitOfWork(engine),
            client_id=settings.google_client_id,
            oauth=SqlOAuthState(engine),
            public_api_url=settings.public_api_url,
            web_origin=settings.web_origin,
            picker_api_key=settings.google_picker_api_key,
            app_id=settings.google_app_id,
            max_import_bytes=settings.google_import_max_bytes,
        )
        if settings.google_enabled and vault
        else None
    )
    return Runtime(
        uploads,
        identity,
        HealthService((DatabaseProbe(engine), StorageProbe(storage))),
        engine,
        analytics,
        intent_router,
        SummaryService(selector or model),
        JoinService(SQLUnitOfWork(engine), storage, parser, executor, settings.query_row_limit),
        SavedItemService(SQLUnitOfWork(engine)),
        threads,
        ActivationService(SQLUnitOfWork(engine), analytics, __version__),
        knowledge,
        ReportService(
            SQLUnitOfWork(engine),
            analytics,
            SMTPEmailDelivery(
                settings.smtp_host,
                settings.smtp_port,
                settings.smtp_username,
                settings.smtp_password,
                settings.smtp_sender,
                settings.smtp_security,
                settings.smtp_ca_file,
            )
            if settings.email_mode == "smtp"
            else DisabledEmailDelivery(),
            settings.web_origin,
        ),
        UnderstandingService(SQLUnitOfWork(engine), storage, parser, columnar),
        CatalogService(SQLUnitOfWork(engine)),
        StudyService(SQLUnitOfWork(engine), analytics),
        OrganizationService(SQLUnitOfWork(engine)),
        refresh,
        MonitoringService(SQLUnitOfWork(engine), analytics, refresh),
        ArtifactService(SQLUnitOfWork(engine)),
        JobService(
            SQLUnitOfWork(engine),
            threads,
            workspace_limit=settings.jobs_workspace_limit,
            lease_seconds=settings.jobs_lease_seconds,
            timeout_seconds=settings.jobs_timeout_seconds,
            queue_limit=settings.jobs_queue_limit,
            max_queries=2 if settings.agent_orchestration_enabled else 1,
        ),
        ForecastService(SQLUnitOfWork(engine), analytics),
        operations,
        ProductUsageService(SQLUnitOfWork(engine), operations),
        DecisionAnalysisService(
            SQLUnitOfWork(engine),
            analytics,
            CpSatAllocationSolver(),
            NumpyPredictionTrainer(),
        ),
        DataBriefService(
            SQLUnitOfWork(engine),
            build_language_model(
                settings, settings.data_brief_max_output_tokens, 120.0, usage_metering
            ),
            storage,
            parser,
            settings.data_brief_sample_values,
            settings.llm_mode != "disabled",
        ),
        pdf_exports,
        usage_metering,
        settings.integration_allow_loopback,
        settings.webhook_master_secret,
        settings.webhook_destinations,
        source_secret_directory=settings.source_secret_directory,
        source_allow_test_loopback=settings.source_allow_test_loopback,
        google_access=google_access,
        connectors=connectors,
        local_registration_enabled=settings.local_registration_enabled,
        email_enabled=settings.email_mode == "smtp",
        email_verification=settings.email_verification,
        upload_chunk_bytes=settings.upload_chunk_bytes,
        upload_inline_bytes=settings.upload_inline_bytes,
        upload_session_hours=settings.upload_session_hours,
        brief_values=settings.data_brief_sample_values > 0,
    )


@dataclass
class Runtime:
    service: WorkspaceService
    identity: IdentityProvider
    health: HealthService
    engine: Engine
    analytics: AnalyticsService
    intent_router: IntentRouterService
    summaries: SummaryService
    joins: JoinService
    saved_items: SavedItemService
    threads: ThreadService
    activation: ActivationService
    knowledge: KnowledgeService
    reports: ReportService
    understanding: UnderstandingService
    catalog: CatalogService
    studies: StudyService
    organizations: OrganizationService
    refresh: RefreshService
    monitoring: MonitoringService
    artifacts: ArtifactService
    jobs: JobService
    forecasts: ForecastService
    operations: OperationsService
    product_usage: ProductUsageService
    decision_analysis: DecisionAnalysisService
    data_brief: DataBriefService
    pdf_exports: PdfExportService
    usage_metering: UsageMeteringService
    integration_allow_loopback: bool = False
    webhook_master_secret: str = field(default="", repr=False)
    webhook_destinations: dict[str, str] | None = None

    source_secret_directory: str = field(default="/run/execplus/source-secrets", repr=False)
    source_allow_test_loopback: bool = False
    google_access: GoogleAccessService | None = None
    connectors: ConnectorService | None = None
    local_registration_enabled: bool = True
    email_enabled: bool = False
    email_verification: Literal["off", "notice", "required"] = "notice"
    upload_chunk_bytes: int = 8 * 1024 * 1024
    upload_inline_bytes: int = 20 * 1024 * 1024
    upload_session_hours: int = 24
    brief_values: bool = False

    @cached_property
    def upload_sessions(self) -> UploadSessionService:
        return UploadSessionService(
            SQLUnitOfWork(self.engine),
            self.service.storage,
            self.service,
            chunk_bytes=self.upload_chunk_bytes,
            inline_bytes=self.upload_inline_bytes,
            session_hours=self.upload_session_hours,
        )

    @cached_property
    def auto_dashboards(self) -> AutoDashboardService:
        return AutoDashboardService(
            SQLUnitOfWork(self.engine),
            self.analytics,
            self.intent_router.patterns.statistics
            if self.intent_router.patterns
            else ScipyPatternStatistics(),
            self.intent_router.model,
            self.brief_values,
        )

    @cached_property
    def oauth_state(self) -> SqlOAuthState:
        return SqlOAuthState(self.engine)

    @cached_property
    def plans(self) -> PlanService:
        return PlanService(SQLUnitOfWork(self.engine))

    @cached_property
    def accounts(self) -> AccountService:
        return AccountService(
            SQLAccountStore(self.engine),
            ScryptPasswords(),
            registration_enabled=self.local_registration_enabled,
            email=self.reports.email if self.email_enabled else None,
            web_origin=self.reports.web_origin,
            verification=self.email_verification,
        )

    @cached_property
    def source_imports(self) -> SourceImportService:
        url = self.engine.url
        extractor = controlled_extractor(
            Path(self.source_secret_directory),
            url.host or "localhost",
            url.port or 5432,
            url.database or "execplus",
            local_test=self.source_allow_test_loopback,
        )
        return SourceImportService(
            SQLUnitOfWork(self.engine), extractor, self.service, self.refresh
        )

    @cached_property
    def integration_access(self) -> IntegrationAccessService:
        return IntegrationAccessService(
            SQLIntegrationStore(self.engine),
            self.studies,
            allow_local_origins=self.integration_allow_loopback,
        )

    @cached_property
    def webhooks(self) -> WebhookService:
        destinations = self.webhook_destinations or {}
        transport = PinnedWebhookTransport(
            destinations, allow_local=self.integration_allow_loopback
        )
        return WebhookService(
            SQLIntegrationStore(self.engine),
            transport,
            self.webhook_master_secret.encode(),
            tuple(transport.destinations),
            allow_local=self.integration_allow_loopback,
        )

    @cached_property
    def incidents(self) -> IncidentService:
        return IncidentService(SQLIncidentStore(self.engine))

    @cached_property
    def access_policies(self) -> AccessPolicyService:
        return AccessPolicyService(SQLUnitOfWork(self.engine))

    @cached_property
    def result_exports(self) -> ResultExportService:
        return ResultExportService(
            SQLUnitOfWork(self.engine),
            self.pdf_exports,
            self.analytics,
            self.studies,
            self.forecasts,
            self.decision_analysis,
            PortableRenderer(),
        )

    @cached_property
    def consolidations(self) -> CompanyConsolidationService:
        return CompanyConsolidationService(SQLConsolidationStore(self.engine), self.analytics)

    @cached_property
    def consolidation_exports(self) -> ConsolidationExportService:
        return ConsolidationExportService(self.consolidations, self.result_exports)
