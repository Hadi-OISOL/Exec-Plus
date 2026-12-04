"""Use case: Loads runtime configuration.

What it does: Validates environment, service, and model settings before API startup.
"""

from functools import lru_cache
from typing import Literal

from cryptography.fernet import Fernet
from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_prefix="EXECPLUS_",
        extra="ignore",
        case_sensitive=False,
        hide_input_in_errors=True,
    )

    environment: Literal["local", "test", "staging", "production"] = "local"
    api_host: str = "0.0.0.0"
    api_port: int = Field(default=8000, ge=1, le=65535)
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    database_url: str = Field(
        default="postgresql+psycopg://execplus:execplus@localhost:5432/execplus", repr=False
    )
    object_store_endpoint: str = "http://localhost:9000"
    object_store_bucket: str = "execplus-local"
    object_store_access_key: str = Field(default="execplus", repr=False)
    object_store_secret_key: str = Field(default="change-me", repr=False)
    source_secret_directory: str = Field(default="/run/execplus/source-secrets", repr=False)
    source_allow_test_loopback: bool = False
    llm_mode: Literal["disabled", "local", "hosted"] = "disabled"
    llm_base_url: str = "http://localhost:11434/v1"
    llm_api_key: str = Field(default="", repr=False)
    llm_small_model: str = ""
    llm_large_model: str = ""
    llm_json_mode: bool = False
    llm_max_output_tokens: int = Field(default=1024, ge=1, le=8192)
    llm_reasoning_effort: Literal["none", "low", "medium", "high", "max"] | None = None
    llm_selection_base_url: str = ""
    llm_selection_model: str = ""
    llm_selection_api_key: str = Field(default="", repr=False)
    data_brief_sample_values: int = Field(default=0, ge=0, le=20)
    data_brief_max_output_tokens: int = Field(default=4096, ge=1024, le=8192)
    agent_context_enabled: bool = False
    agent_orchestration_enabled: bool = False
    agent_review_model_enabled: bool = False
    agent_synthesis_enabled: bool = False
    agent_retrieval_expansion_enabled: bool = False
    production_evidence_path: str = ""
    email_mode: Literal["disabled", "smtp"] = "disabled"
    smtp_host: str = ""
    smtp_port: int = Field(default=465, ge=1, le=65535)
    smtp_username: str = ""
    smtp_password: str = Field(default="", repr=False)
    smtp_sender: str = ""
    smtp_security: Literal["ssl", "starttls", "none"] = "ssl"
    smtp_ca_file: str = ""
    email_verification: Literal["off", "notice", "required"] = "notice"
    vector_mode: Literal["disabled"] = "disabled"
    max_upload_bytes: int = Field(default=500 * 1024 * 1024, ge=1, le=2 * 1024**3 - 1)
    upload_chunk_bytes: int = Field(default=8 * 1024 * 1024, ge=64 * 1024, le=64 * 1024 * 1024)
    upload_inline_bytes: int = Field(default=20 * 1024 * 1024, ge=0, le=2 * 1024**3 - 1)
    upload_session_hours: int = Field(default=24, ge=1, le=168)
    user_storage_quota_bytes: int = Field(default=5 * 1024**3, ge=0, le=10**12)
    formula_cells: Literal["reject", "keep_as_text"] = "keep_as_text"
    duckdb_extension_directory: str = "/opt/execplus/duckdb-extensions"
    web_origin: str = "http://localhost:3000"
    local_registration_enabled: bool = True
    trusted_proxies: list[str] = Field(default_factory=list)
    mobile_return_urls: list[str] = Field(default_factory=list)
    session_cookie_secure: bool | None = None
    api_docs_enabled: bool | None = None
    integration_allow_loopback: bool = False
    webhook_master_secret: str = Field(default="", repr=False)
    webhook_destinations: dict[str, str] = Field(default_factory=dict, repr=False)
    query_timeout_seconds: float = Field(default=15.0, gt=0, le=300, allow_inf_nan=False)
    query_memory_limit_mb: int = Field(default=256, ge=1, le=16384)
    query_row_limit: int = Field(default=10_000, ge=1, le=100_000)
    query_threads: int = Field(default=1, ge=1, le=8)
    query_input_rows: int = Field(default=200_000, ge=1, le=200_000)
    query_input_cells: int = Field(default=2_000_000, ge=1, le=2_000_000)
    query_result_rows: int = Field(default=100_000, ge=1, le=100_000)
    query_concurrent_limit: int = Field(default=8, ge=1, le=64)
    query_workspace_concurrent_limit: int = Field(default=4, ge=1, le=64)
    query_queue_seconds: float = Field(default=15.0, ge=0, le=300, allow_inf_nan=False)
    exotic_readers_enabled: bool = True
    forecasting_enabled: bool = True
    decision_analysis_enabled: bool = True
    columnar_ingest_enabled: bool = False
    columnar_work_directory: str = ""
    columnar_cache_directory: str = ""
    columnar_cache_bytes: int = Field(default=20 * 1024**3, ge=1)
    columnar_ingest_memory_mb: int = Field(default=2048, ge=64, le=65_536)
    columnar_ingest_threads: int = Field(default=4, ge=1, le=32)
    columnar_max_rows: int = Field(default=50_000_000, ge=1, le=1_000_000_000)
    columnar_query_timeout_seconds: float = Field(default=120.0, gt=0, le=900, allow_inf_nan=False)
    columnar_query_memory_mb: int = Field(default=2048, ge=64, le=65_536)
    columnar_query_threads: int = Field(default=4, ge=1, le=32)
    columnar_spill_mb: int = Field(default=20_480, ge=1, le=1_048_576)
    jobs_workspace_limit: int = Field(default=2, ge=1, le=8)
    jobs_lease_seconds: int = Field(default=30, ge=5, le=120)
    jobs_timeout_seconds: int = Field(default=100, ge=1, le=120)
    jobs_queue_limit: int = Field(default=32, ge=1, le=100)
    google_client_id: str = ""
    google_client_secret: str = Field(default="", repr=False)
    google_picker_api_key: str = ""
    google_app_id: str = ""
    token_encryption_key: str = Field(default="", repr=False)
    public_api_url: str = "http://localhost:8000"
    google_auth_url: str = "https://accounts.google.com/o/oauth2/v2/auth"
    google_token_url: str = "https://oauth2.googleapis.com/token"
    google_revoke_url: str = "https://oauth2.googleapis.com/revoke"
    google_sheets_url: str = "https://sheets.googleapis.com/v4"
    google_import_max_bytes: int = Field(default=100 * 1024 * 1024, ge=1024, le=2 * 1024**3 - 1)

    quickbooks_client_id: str = ""
    quickbooks_client_secret: str = Field(default="", repr=False)
    quickbooks_environment: Literal["production", "sandbox"] = "production"
    xero_client_id: str = ""
    xero_client_secret: str = Field(default="", repr=False)
    xero_scopes: str = (
        "offline_access accounting.transactions.read accounting.contacts.read "
        "accounting.settings.read"
    )
    zoho_client_id: str = ""
    zoho_client_secret: str = Field(default="", repr=False)
    zoho_data_center: Literal["com", "eu", "in", "com.au", "jp", "ca", "sa", "com.cn"] = "com"
    bigquery_enabled: bool = False
    odoo_enabled: bool = False
    database_connector_enabled: bool = False
    mysql_connector_enabled: bool = False
    mssql_connector_enabled: bool = False
    database_connector_max_rows: int = Field(default=1_000_000, ge=1, le=50_000_000)
    connector_allow_private_hosts: bool | None = None
    connector_max_rows: int = Field(default=100_000, ge=1, le=200_000)

    @property
    def google_enabled(self) -> bool:
        return bool(self.google_client_id.strip())

    @property
    def private_hosts_allowed(self) -> bool:
        if self.connector_allow_private_hosts is not None:
            return self.connector_allow_private_hosts
        return self.environment in {"local", "test"}

    @property
    def enabled_connectors(self) -> tuple[str, ...]:
        enabled = []
        if self.quickbooks_client_id.strip():
            enabled.append("quickbooks")
        if self.xero_client_id.strip():
            enabled.append("xero")
        if self.zoho_client_id.strip():
            enabled.append("zoho_books")
        if self.bigquery_enabled and self.google_enabled:
            enabled.append("bigquery")
        if self.odoo_enabled:
            enabled.append("odoo")
        if self.database_connector_enabled:
            enabled.append("postgresql")
        if self.mysql_connector_enabled:
            enabled.append("mysql")
        if self.mssql_connector_enabled:
            enabled.append("sqlserver")
        return tuple(enabled)

    @model_validator(mode="after")
    def validate_connectors(self) -> "Settings":
        pairs = (
            ("QuickBooks", self.quickbooks_client_id, self.quickbooks_client_secret),
            ("Xero", self.xero_client_id, self.xero_client_secret),
            ("Zoho Books", self.zoho_client_id, self.zoho_client_secret),
        )
        for name, identifier, secret in pairs:
            if bool(identifier.strip()) != bool(secret.strip()):
                raise ValueError(f"{name} requires both its client id and client secret")
        if self.bigquery_enabled and not self.google_enabled:
            raise ValueError("BigQuery requires the Google client settings")
        if self.enabled_connectors and not self.google_enabled:
            try:
                Fernet(self.token_encryption_key.encode())
            except (ValueError, TypeError):
                raise ValueError(
                    "Connectors require EXECPLUS_TOKEN_ENCRYPTION_KEY, a Fernet key"
                ) from None
        return self

    @model_validator(mode="after")
    def validate_model_route(self) -> "Settings":
        if self.source_allow_test_loopback and self.environment != "test":
            raise ValueError("Loopback source fixtures are restricted to the test environment")
        if self.integration_allow_loopback and self.environment not in {"local", "test"}:
            raise ValueError("Loopback integration hosts are restricted to local/test environments")
        if bool(self.webhook_master_secret) != bool(self.webhook_destinations):
            raise ValueError(
                "Webhook delivery needs both a protected master secret and pinned destinations"
            )
        if self.webhook_master_secret and len(self.webhook_master_secret.encode()) < 32:
            raise ValueError("Webhook master secret must contain at least 32 bytes")
        if self.llm_mode != "disabled" and not self.llm_small_model.strip():
            raise ValueError("An active language-model route requires EXECPLUS_LLM_SMALL_MODEL")
        if self.llm_mode != "disabled" and not self.llm_large_model.strip():
            raise ValueError("An active language-model route requires EXECPLUS_LLM_LARGE_MODEL")
        if self.llm_mode == "hosted" and not self.llm_api_key.strip():
            raise ValueError("A hosted language-model route requires EXECPLUS_LLM_API_KEY")
        if bool(self.llm_selection_base_url.strip()) != bool(self.llm_selection_model.strip()):
            raise ValueError("Selection requires both a base URL and model name")
        if self.llm_mode == "disabled" and self.llm_selection_model:
            raise ValueError("Selection requires an active primary model")
        if self.smtp_security == "none" and self.environment not in {"local", "test"}:
            raise ValueError("Unencrypted SMTP is restricted to local/test fake mail servers")
        if self.email_mode == "smtp" and not all(
            (self.smtp_host, self.smtp_sender)
            + (() if self.smtp_security == "none" else (self.smtp_username, self.smtp_password))
        ):
            raise ValueError("SMTP delivery requires host, username, password and sender")
        if self.email_verification == "required" and self.email_mode != "smtp":
            raise ValueError("Required email verification needs EXECPLUS_EMAIL_MODE=smtp")
        if self.google_enabled:
            if not self.google_client_secret.strip():
                raise ValueError("Google sign-in requires EXECPLUS_GOOGLE_CLIENT_SECRET")
            try:
                Fernet(self.token_encryption_key.encode())
            except (ValueError, TypeError):
                raise ValueError(
                    "Google sign-in requires EXECPLUS_TOKEN_ENCRYPTION_KEY, a Fernet key"
                ) from None
            local = self.environment in {"local", "test"}
            for name in (
                "google_auth_url",
                "google_token_url",
                "google_revoke_url",
                "google_sheets_url",
            ):
                if not (getattr(self, name).startswith("https://") or local):
                    raise ValueError(f"EXECPLUS_{name.upper()} must use https outside local/test")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
