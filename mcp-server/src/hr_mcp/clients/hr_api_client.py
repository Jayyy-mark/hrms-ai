"""Centralized, OWASP-hardened async HTTP client from MCP Server -> Next.js HRMS REST API."""
from __future__ import annotations

import uuid
from typing import Any, Dict, Optional

import httpx

from src.hr_mcp.auth.oauth_client import OAuthClient, OAuthClientError
from src.hr_mcp.config import Settings

# Sensitive HR fields redacted by default unless explicitly permitted
DEFAULT_REDACTED_FIELDS = {
    "passwordHash",
    "secretHash",
    "bankAccountNo",
    "nrcNo",
    "encryptedApiKey",
}


def redact_sensitive(obj: Any) -> Any:
    """Recursively strip sensitive credentials/PII from API payloads before exposing to LLMs."""
    if isinstance(obj, dict):
        return {
            k: ("[REDACTED]" if k in DEFAULT_REDACTED_FIELDS else redact_sensitive(v))
            for k, v in obj.items()
        }
    if isinstance(obj, list):
        return [redact_sensitive(item) for item in obj]
    return obj


class HRApiError(RuntimeError):
    def __init__(self, message: str, status_code: int = 500) -> None:
        super().__init__(message)
        self.status_code = status_code


class HRAPIClient:
    """Reusable async client injecting OAuth2 Bearer + Delegated User Assertion + Company Scope."""

    def __init__(self, settings: Settings, oauth: OAuthClient) -> None:
        self._settings = settings
        self._oauth = oauth
        self._base_url = settings.hr_api_base_url.rstrip("/")
        self._http = httpx.AsyncClient(
            base_url=self._base_url,
            verify=settings.oauth_verify_tls if settings.is_production else False,
            timeout=httpx.Timeout(
                connect=settings.http_connect_timeout_seconds,
                read=settings.http_read_timeout_seconds,
                write=15.0,
                pool=5.0,
            ),
        )

    async def request(
        self,
        method: str,
        path: str,
        *,
        user_assertion: str,
        company_id: Optional[str] = None,
        params: Optional[Dict[str, Any]] = None,
        json_body: Optional[Dict[str, Any]] = None,
        redact: bool = True,
    ) -> Any:
        correlation_id = str(uuid.uuid4())
        query = {k: v for k, v in (params or {}).items() if v is not None and v != ""}
        if company_id and company_id != "__all__" and "companyId" not in query:
            query["companyId"] = company_id

        for attempt in range(2):
            try:
                access_token = await self._oauth.get_access_token()
            except OAuthClientError as exc:
                raise HRApiError(str(exc), status_code=503) from exc

            headers = {
                "Accept": "application/json",
                "Authorization": f"Bearer {access_token}",
                "X-HRMS-User-Assertion": user_assertion,
                "X-Correlation-Id": correlation_id,
            }
            if company_id and company_id != "__all__":
                headers["X-Company-Scope"] = company_id

            try:
                resp = await self._http.request(
                    method=method.upper(),
                    url=path,
                    params=query or None,
                    json=json_body,
                    headers=headers,
                )
            except httpx.TimeoutException as exc:
                raise HRApiError("HRMS API request timed out.", status_code=504) from exc
            except httpx.HTTPError as exc:
                raise HRApiError(f"HRMS API transport error: {exc.__class__.__name__}", status_code=502) from exc

            # Single safe retry on 401 (expired/rotated machine token) for read operations
            if resp.status_code == 401 and attempt == 0 and method.upper() == "GET":
                await self._oauth.invalidate_token(access_token)
                continue

            if resp.status_code == 503:
                raise HRApiError("HRMS MCP AI service is currently disabled (maintenance mode).", status_code=503)
            if resp.status_code == 403:
                raise HRApiError("Permission denied for this operation or company scope.", status_code=403)
            if resp.status_code == 404:
                raise HRApiError("Requested HRMS record was not found.", status_code=404)
            if resp.status_code == 429:
                raise HRApiError("Rate limit exceeded. Please wait briefly.", status_code=429)
            if resp.status_code >= 400:
                try:
                    err_detail = resp.json().get("error", f"HRMS API error ({resp.status_code})")
                except Exception:
                    err_detail = f"HRMS API error ({resp.status_code})"
                raise HRApiError(str(err_detail), status_code=resp.status_code)

            try:
                data = resp.json()
            except Exception:
                return {"ok": True}
            return redact_sensitive(data) if redact else data

        raise HRApiError("HRMS API authentication failed after retry.", status_code=401)

    async def download_bytes(
        self,
        path: str,
        *,
        user_assertion: str,
        company_id: Optional[str] = None,
    ) -> bytes:
        access_token = await self._oauth.get_access_token()
        headers = {
            "Authorization": f"Bearer {access_token}",
            "X-HRMS-User-Assertion": user_assertion,
        }
        if company_id and company_id != "__all__":
            headers["X-Company-Scope"] = company_id
        resp = await self._http.get(path, headers=headers)
        if resp.status_code != 200:
            raise HRApiError(f"Failed to download file (HTTP {resp.status_code}).", status_code=resp.status_code)
        return resp.content

    async def close(self) -> None:
        await self._http.aclose()
