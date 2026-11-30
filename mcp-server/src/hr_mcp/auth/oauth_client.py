"""OAuth 2.0 Client Credentials client with single-flight locking and monotonic expiry."""
from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass
from typing import Optional

import httpx

from src.hr_mcp.config import Settings


@dataclass(frozen=True)
class CachedToken:
    access_token: str
    expires_at_monotonic: float
    scope: str = ""


class OAuthClientError(RuntimeError):
    """Raised when machine OAuth token acquisition fails."""


class OAuthClient:
    """Thread/task-safe async OAuth 2.0 Client Credentials manager."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._token: Optional[CachedToken] = None
        self._lock = asyncio.Lock()
        self._http = httpx.AsyncClient(
            verify=settings.oauth_verify_tls if settings.is_production else False,
            timeout=httpx.Timeout(
                connect=settings.http_connect_timeout_seconds,
                read=settings.http_read_timeout_seconds,
                write=10.0,
                pool=5.0,
            ),
        )

    def is_token_expired(self) -> bool:
        if self._token is None:
            return True
        return time.monotonic() >= (
            self._token.expires_at_monotonic - self._settings.token_expiry_buffer_seconds
        )

    async def get_access_token(self) -> str:
        if not self.is_token_expired() and self._token is not None:
            return self._token.access_token

        async with self._lock:
            if not self.is_token_expired() and self._token is not None:
                return self._token.access_token
            token = await self.request_access_token()
            self._token = token
            return token.access_token

    async def request_access_token(self) -> CachedToken:
        if not self._settings.oauth_client_secret:
            raise OAuthClientError("OAUTH_CLIENT_SECRET is not configured.")

        try:
            resp = await self._http.post(
                self._settings.oauth_token_url,
                data={
                    "grant_type": "client_credentials",
                    "client_id": self._settings.oauth_client_id,
                    "client_secret": self._settings.oauth_client_secret,
                },
                headers={"Accept": "application/json"},
            )
        except httpx.HTTPError as exc:
            raise OAuthClientError(f"Unable to reach HRMS OAuth endpoint: {exc.__class__.__name__}") from exc

        if resp.status_code == 503:
            raise OAuthClientError("HRMS MCP integration is currently disabled (maintenance mode).")
        if resp.status_code != 200:
            raise OAuthClientError(f"OAuth token acquisition rejected (HTTP {resp.status_code}).")

        payload = resp.json()
        access_token = payload.get("access_token")
        expires_in = int(payload.get("expires_in", 900))
        if not access_token:
            raise OAuthClientError("OAuth response missing access_token.")

        return CachedToken(
            access_token=str(access_token),
            expires_at_monotonic=time.monotonic() + max(60, expires_in),
            scope=str(payload.get("scope", "")),
        )

    async def invalidate_token(self, failed_token: str) -> None:
        async with self._lock:
            if self._token is not None and self._token.access_token == failed_token:
                self._token = None

    async def close(self) -> None:
        await self._http.aclose()

    async def __aenter__(self) -> "OAuthClient":
        return self

    async def __aexit__(self, exc_type, exc, tb) -> None:
        await self.close()
