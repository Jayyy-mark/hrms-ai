"""Online & Offline LLM/Embedding factory with Provider-Native Web Search & citation normalizer."""
from __future__ import annotations

import os
from typing import Any, Dict, List, Literal, Optional
from urllib.parse import urlparse

from langchain_core.embeddings import Embeddings
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import BaseMessage
from pydantic import BaseModel, Field


class ProviderConfig(BaseModel):
    mode: Literal["online", "offline"] = "online"
    provider: Literal["openai", "gemini", "anthropic", "custom"] = "gemini"
    llm_base_url: Optional[str] = None
    llm_model: str = "gemini-3.5-flash-lite"
    embedding_base_url: Optional[str] = None
    embedding_model: str = "gemini-embedding-2"
    api_key: Optional[str] = None
    web_search_enabled: bool = True
    web_search_mode: Literal["provider_native", "duckduckgo", "searxng", "disabled"] = "provider_native"
    searxng_url: Optional[str] = None
    max_searches_per_turn: int = Field(default=4, ge=1, le=10)
    default_weather_city: str = "Yangon, Myanmar"
    assistant_name: str = "HRMS Assistant"
    assistant_logo_url: Optional[str] = None
    welcome_greeting: Optional[str] = None
    theme_preset: str = "claude-warm"


def supports_provider_native_search(cfg: ProviderConfig) -> bool:
    return (
        cfg.mode == "online"
        and cfg.web_search_enabled
        and cfg.web_search_mode == "provider_native"
        and cfg.provider in ("openai", "gemini", "anthropic")
    )


def create_chat_model(
    cfg: ProviderConfig,
    *,
    enable_native_web_search: bool = False,
    temperature: float = 0.2,
) -> Any:
    """Instantiate LangChain chat model for Online (OpenAI/Gemini/Anthropic/Custom) or Offline Local URL."""
    if cfg.mode == "offline" or cfg.provider == "custom":
        from langchain_openai import ChatOpenAI

        base_url = (cfg.llm_base_url or "http://localhost:11434/v1").rstrip("/")
        return ChatOpenAI(
            model=cfg.llm_model,
            base_url=base_url,
            api_key=cfg.api_key or "local-no-key-required",
            temperature=temperature,
            timeout=60,
        )

    if cfg.provider == "openai":
        from langchain_openai import ChatOpenAI

        kwargs: Dict[str, Any] = {
            "model": cfg.llm_model,
            "api_key": cfg.api_key or "",
            "temperature": temperature,
            "timeout": 60,
        }
        if cfg.llm_base_url:
            kwargs["base_url"] = cfg.llm_base_url.rstrip("/")
        if enable_native_web_search:
            kwargs["use_responses_api"] = True
        model: BaseChatModel = ChatOpenAI(**kwargs)
        if enable_native_web_search:
            return model.bind_tools([{"type": "web_search"}])
        return model

    if cfg.provider == "gemini":
        from langchain_google_genai import ChatGoogleGenerativeAI

        gemini_key = cfg.api_key or os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or ""
        model = ChatGoogleGenerativeAI(
            model=cfg.llm_model or "gemini-3.5-flash-lite",
            google_api_key=gemini_key,
            temperature=temperature,
        )
        if enable_native_web_search:
            return model.bind_tools([{"google_search": {}}])
        return model

    if cfg.provider == "anthropic":
        from langchain_anthropic import ChatAnthropic

        model = ChatAnthropic(
            model=cfg.llm_model,
            api_key=cfg.api_key or "",
            temperature=temperature,
            timeout=60,
        )
        if enable_native_web_search:
            return model.bind_tools(
                [
                    {
                        "type": "web_search_20250305",
                        "name": "web_search",
                        "max_uses": cfg.max_searches_per_turn,
                    }
                ]
            )
        return model

    raise ValueError(f"Unsupported provider: {cfg.provider}")


def create_embeddings(cfg: ProviderConfig) -> Embeddings:
    """Instantiate Online or Offline embedding model for Qdrant RAG."""
    if cfg.mode == "offline" or cfg.provider in ("custom", "anthropic"):
        from langchain_openai import OpenAIEmbeddings

        base_url = (cfg.embedding_base_url or cfg.llm_base_url or "http://localhost:11434/v1").rstrip("/")
        return OpenAIEmbeddings(
            model=cfg.embedding_model or "nomic-embed-text",
            base_url=base_url,
            api_key=cfg.api_key or "local-no-key-required",
        )

    if cfg.provider == "gemini":
        from langchain_google_genai import GoogleGenerativeAIEmbeddings

        gemini_key = cfg.api_key or os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or ""
        return GoogleGenerativeAIEmbeddings(
            model=cfg.embedding_model or "gemini-embedding-2",
            google_api_key=gemini_key,
        )

    from langchain_openai import OpenAIEmbeddings

    kwargs: Dict[str, Any] = {
        "model": cfg.embedding_model or "text-embedding-3-small",
        "api_key": cfg.api_key or "",
    }
    if cfg.embedding_base_url:
        kwargs["base_url"] = cfg.embedding_base_url.rstrip("/")
    return OpenAIEmbeddings(**kwargs)


def extract_text_content(message: BaseMessage) -> str:
    """Safely extract plain text from string or multi-block provider responses."""
    content = message.content
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: List[str] = []
        for block in content:
            if isinstance(block, str):
                parts.append(block)
            elif isinstance(block, dict) and block.get("type") == "text":
                parts.append(str(block.get("text", "")))
        return "\n".join(p for p in parts if p)
    return str(content or "")


def extract_native_citations(message: BaseMessage) -> List[Dict[str, str]]:
    """Normalize OpenAI, Google Gemini, and Anthropic server-side web search citations."""
    seen = set()
    citations: List[Dict[str, str]] = []

    def add(title: str, url: str, snippet: str = "") -> None:
        clean_url = (url or "").strip()
        if not clean_url or clean_url in seen or not clean_url.startswith(("http://", "https://")):
            return
        seen.add(clean_url)
        domain = urlparse(clean_url).netloc.replace("www.", "")
        citations.append(
            {
                "title": (title or domain or "Web Source").strip()[:140],
                "url": clean_url,
                "domain": domain,
                "snippet": (snippet or "").strip()[:240],
            }
        )

    # 1. OpenAI Responses API & Anthropic content blocks
    if isinstance(message.content, list):
        for block in message.content:
            if not isinstance(block, dict):
                continue
            for ann in block.get("annotations", []) or []:
                if isinstance(ann, dict) and ann.get("type") == "url_citation":
                    add(str(ann.get("title", "")), str(ann.get("url", "")))
            for cit in block.get("citations", []) or []:
                if isinstance(cit, dict):
                    add(str(cit.get("title", "")), str(cit.get("url", "")), str(cit.get("cited_text", "")))

    # 2. Google Gemini grounding_metadata
    meta = getattr(message, "response_metadata", {}) or {}
    grounding = meta.get("grounding_metadata") or {}
    for chunk in grounding.get("grounding_chunks", []) or []:
        web = chunk.get("web") if isinstance(chunk, dict) else None
        if isinstance(web, dict):
            add(str(web.get("title", "")), str(web.get("uri", "")))

    return citations[:10]
