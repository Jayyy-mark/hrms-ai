"""Validated configuration for the HRMS MCP & LangGraph AI Server."""
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"
    log_level: str = "INFO"

    hr_api_base_url: str = "http://localhost:3000"
    oauth_token_url: str = "http://localhost:3000/api/oauth/token"
    oauth_client_id: str = "hr-mcp-production"
    oauth_client_secret: str = ""
    mcp_oauth_secret: str = ""
    oauth_verify_tls: bool = True

    redis_url: str = ""
    qdrant_url: str = "http://localhost:6333"
    qdrant_api_key: str = ""
    qdrant_collection: str = "hrms_documents"

    ai_encryption_key: str = ""

    http_connect_timeout_seconds: float = 5.0
    http_read_timeout_seconds: float = 25.0
    token_expiry_buffer_seconds: int = 60

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    cfg = Settings()
    if cfg.is_production and (not cfg.oauth_client_secret or len(cfg.mcp_oauth_secret) < 32):
        raise RuntimeError(
            "CRITICAL: OAUTH_CLIENT_SECRET and MCP_OAUTH_SECRET (>= 32 chars) must be set in production."
        )
    return cfg
