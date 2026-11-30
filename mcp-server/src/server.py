"""FastAPI SSE Chat, RAG Sync, and Configuration Server for the HRMS MCP AI Platform."""
from __future__ import annotations

import json
import os
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional

import jwt
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from src.agent.graph import AgentMode, run_chat_turn_stream
from src.agent.llm_factory import ProviderConfig, create_chat_model, create_embeddings
from src.agent.qdrant_rag import QdrantRagEngine
from src.agent.security import scrub_pii
from src.hr_mcp.auth.oauth_client import OAuthClient
from src.hr_mcp.clients.hr_api_client import HRAPIClient, HRApiError
from src.hr_mcp.config import get_settings
from src.hr_mcp.tools.registry import ToolContext, build_hr_tools

CONFIG_FILE = os.path.join(os.path.dirname(__file__), "..", ".ai_provider_config.json")


class RuntimeState:
    oauth: OAuthClient
    hr_api: HRAPIClient
    rag: QdrantRagEngine
    tools: Dict[str, Any]
    provider_config: ProviderConfig


state = RuntimeState()


def load_provider_config() -> ProviderConfig:
    env_gemini_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or ""
    if os.path.exists(CONFIG_FILE):
        try:
            with open(CONFIG_FILE, "r", encoding="utf-8") as fh:
                cfg = ProviderConfig(**json.load(fh))
                if cfg.provider == "gemini" and not cfg.api_key and env_gemini_key:
                    cfg.api_key = env_gemini_key
                return cfg
        except Exception:
            pass
    return ProviderConfig(
        mode="online",
        provider="gemini",
        llm_model="gemini-3.5-flash-lite",
        embedding_model="gemini-embedding-2",
        api_key=env_gemini_key or None,
    )


def save_provider_config(cfg: ProviderConfig) -> None:
    with open(CONFIG_FILE, "w", encoding="utf-8") as fh:
        json.dump(cfg.model_dump(), fh, indent=2)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    state.oauth = OAuthClient(settings)
    state.hr_api = HRAPIClient(settings, state.oauth)
    state.rag = QdrantRagEngine(settings)
    state.tools = build_hr_tools()
    state.provider_config = load_provider_config()
    try:
        yield
    finally:
        await state.hr_api.close()
        await state.oauth.close()


app = FastAPI(title="HRMS MCP & LangGraph AI Server", version="1.0.0", lifespan=lifespan)

allowed_origins = [
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3001,http://localhost:3000").split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "OPTIONS"],
    allow_headers=["*"],
)


def verify_delegated_assertion(assertion: Optional[str]) -> Dict[str, Any]:
    if not assertion:
        raise HTTPException(status_code=401, detail="Missing delegated user assertion.")
    settings = get_settings()
    secret = settings.mcp_oauth_secret or "dev-only-mcp-oauth-secret-change-in-production-0000"
    try:
        payload = jwt.decode(
            assertion,
            secret,
            algorithms=["HS256"],
            issuer="hrms-user-assertion",
            audience="hrms-mcp-delegated",
        )
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired user assertion.") from exc

    role = str(payload.get("role", ""))
    if role not in ("SUPER_ADMIN", "ADMIN"):
        raise HTTPException(status_code=403, detail="Only Super Admin and Admin users may access the AI Assistant.")
    return payload


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "tools_count": len(state.tools),
        "mode": state.provider_config.mode,
        "provider": state.provider_config.provider,
    }


@app.get("/api/tools")
async def list_tools():
    return {
        "tools": [
            {
                "name": t.name,
                "label": t.label,
                "module": t.module,
                "description": t.description,
                "isWrite": t.is_write,
            }
            for t in state.tools.values()
        ]
    }


@app.get("/api/config")
async def get_config(x_hrms_user_assertion: Optional[str] = Header(default=None)):
    verify_delegated_assertion(x_hrms_user_assertion)
    dumped = state.provider_config.model_dump()
    # Never return plaintext API key back to browser
    dumped["has_api_key"] = bool(dumped.get("api_key"))
    dumped["api_key"] = ""
    return {"config": dumped}


class ConfigUpdateRequest(BaseModel):
    mode: Optional[str] = None
    provider: Optional[str] = None
    llm_base_url: Optional[str] = None
    llm_model: Optional[str] = None
    embedding_base_url: Optional[str] = None
    embedding_model: Optional[str] = None
    api_key: Optional[str] = None
    web_search_enabled: Optional[bool] = None
    web_search_mode: Optional[str] = None
    searxng_url: Optional[str] = None
    max_searches_per_turn: Optional[int] = None
    default_weather_city: Optional[str] = None
    assistant_name: Optional[str] = None
    assistant_logo_url: Optional[str] = None
    welcome_greeting: Optional[str] = None
    theme_preset: Optional[str] = None


@app.put("/api/config")
async def update_config(
    body: ConfigUpdateRequest,
    x_hrms_user_assertion: Optional[str] = Header(default=None),
):
    verify_delegated_assertion(x_hrms_user_assertion)
    current = state.provider_config.model_dump()
    updates = body.model_dump(exclude_none=True)
    # Preserve existing API key if UI sent blank
    if "api_key" in updates and not updates["api_key"]:
        updates.pop("api_key")
    current.update(updates)
    state.provider_config = ProviderConfig(**current)
    save_provider_config(state.provider_config)
    res = state.provider_config.model_dump()
    res["has_api_key"] = bool(res.get("api_key"))
    res["api_key"] = ""
    return {"config": res}


@app.post("/api/config/test")
async def test_model_connection(x_hrms_user_assertion: Optional[str] = Header(default=None)):
    verify_delegated_assertion(x_hrms_user_assertion)
    results: Dict[str, Any] = {"llm": {"ok": False}, "embedding": {"ok": False}}
    try:
        llm = create_chat_model(state.provider_config, enable_native_web_search=False)
        await llm.ainvoke("Reply with OK.")
        results["llm"] = {"ok": True, "model": state.provider_config.llm_model}
    except Exception as exc:
        results["llm"] = {"ok": False, "error": scrub_pii(str(exc))[:180]}
    try:
        emb = create_embeddings(state.provider_config)
        vec = emb.embed_query("HRMS health check")
        results["embedding"] = {"ok": True, "dimensions": len(vec)}
    except Exception as exc:
        results["embedding"] = {"ok": False, "error": scrub_pii(str(exc))[:180]}
    return results


class ChatStreamRequest(BaseModel):
    message: str
    history: List[Dict[str, str]] = []
    mode: AgentMode = "auto"
    company_id: Optional[str] = None


@app.post("/api/chat/stream")
async def chat_stream(
    body: ChatStreamRequest,
    x_hrms_user_assertion: Optional[str] = Header(default=None),
):
    user = verify_delegated_assertion(x_hrms_user_assertion)
    role = str(user.get("role", ""))
    effective_company_id = (
        body.company_id
        if role == "SUPER_ADMIN"
        else user.get("companyId")
    )

    # Resolve allowed company IDs for Qdrant RAG filtering
    allowed_company_ids: Optional[List[str]] = None
    if effective_company_id and effective_company_id != "__all__":
        try:
            comp_res = await state.hr_api.request(
                "GET",
                "/api/companies",
                user_assertion=x_hrms_user_assertion or "",
                company_id=effective_company_id,
            )
            allowed_company_ids = [c["id"] for c in comp_res.get("companies", []) if "id" in c]
            if effective_company_id not in allowed_company_ids:
                allowed_company_ids.append(effective_company_id)
        except Exception:
            allowed_company_ids = [effective_company_id]

    tool_ctx = ToolContext(
        user_assertion=x_hrms_user_assertion or "",
        company_id=effective_company_id,
        user_role=role,
    )

    async def event_gen():
        async for ev in run_chat_turn_stream(
            message=body.message,
            history=body.history,
            mode=body.mode,
            cfg=state.provider_config,
            hr_api=state.hr_api,
            hr_tools=state.tools,
            rag_engine=state.rag,
            tool_ctx=tool_ctx,
            allowed_company_ids=allowed_company_ids,
        ):
            yield f"data: {json.dumps(ev)}\n\n"

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


class ConfirmWriteRequest(BaseModel):
    tool_name: str
    args: Dict[str, Any] = {}
    company_id: Optional[str] = None


@app.post("/api/chat/confirm")
async def confirm_write_tool(
    body: ConfirmWriteRequest,
    x_hrms_user_assertion: Optional[str] = Header(default=None),
):
    user = verify_delegated_assertion(x_hrms_user_assertion)
    spec = state.tools.get(body.tool_name)
    if not spec or not spec.is_write:
        raise HTTPException(status_code=400, detail="Unknown or non-write tool.")

    role = str(user.get("role", ""))
    effective_company_id = body.company_id if role == "SUPER_ADMIN" else user.get("companyId")
    ctx = ToolContext(
        user_assertion=x_hrms_user_assertion or "",
        company_id=effective_company_id,
        user_role=role,
    )
    try:
        result = await spec.handler(state.hr_api, ctx, body.args)
        return {"ok": True, "result": result}
    except HRApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@app.post("/api/rag/sync")
async def sync_rag_documents(
    company_id: Optional[str] = None,
    x_hrms_user_assertion: Optional[str] = Header(default=None),
):
    user = verify_delegated_assertion(x_hrms_user_assertion)
    role = str(user.get("role", ""))
    effective_company_id = company_id if role == "SUPER_ADMIN" else user.get("companyId")

    docs_resp = await state.hr_api.request(
        "GET",
        "/api/documents",
        user_assertion=x_hrms_user_assertion or "",
        company_id=effective_company_id,
    )
    documents = docs_resp.get("documents", [])
    indexed_files = 0
    total_chunks = 0
    errors: List[str] = []

    for doc in documents:
        file_url = str(doc.get("fileUrl", ""))
        if not file_url.startswith("/api/files/"):
            continue
        ext = file_url.rsplit(".", 1)[-1].lower() if "." in file_url else ""
        if ext not in ("pdf", "docx", "txt", "csv"):
            continue
        try:
            raw = await state.hr_api.download_bytes(
                file_url,
                user_assertion=x_hrms_user_assertion or "",
                company_id=effective_company_id,
            )
            chunks = state.rag.index_document(
                document_id=doc["id"],
                title=doc.get("title", "Document"),
                category=doc.get("category", "OTHER"),
                company_id=doc.get("companyId") or effective_company_id,
                department_id=doc.get("departmentId"),
                raw_bytes=raw,
                file_ext=ext,
                cfg=state.provider_config,
            )
            indexed_files += 1
            total_chunks += chunks
        except Exception as exc:
            errors.append(f"{doc.get('title', doc['id'])}: {scrub_pii(str(exc))[:120]}")

    return {"indexed_files": indexed_files, "total_chunks": total_chunks, "errors": errors}
