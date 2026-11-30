"""LangGraph 4-Agent Orchestrator: General/Web + HR MCP Tools + Qdrant RAG + HR Analytics."""
from __future__ import annotations

import json
import re
import uuid
from typing import Any, AsyncGenerator, Dict, List, Literal, Optional, TypedDict

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langgraph.graph import END, StateGraph

from src.agent.llm_factory import (
    ProviderConfig,
    create_chat_model,
    extract_native_citations,
    extract_text_content,
    supports_provider_native_search,
)
from src.agent.qdrant_rag import QdrantRagEngine
from src.agent.router import (
    AgentMode,
    WEATHER_KEYWORDS,
    WEB_KEYWORDS,
    decide_route,
)
from src.agent.security import check_prompt_injection, frame_untrusted_context, scrub_pii
from src.agent.web_tools import fallback_web_search, fetch_weather
from src.hr_mcp.clients.hr_api_client import HRAPIClient, HRApiError
from src.hr_mcp.tools.registry import HrToolSpec, ToolContext

class AgentState(TypedDict):
    message: str
    history: List[Dict[str, str]]
    mode: AgentMode
    route: str
    blocked: bool
    block_reason: str
    answer: str
    tool_events: List[Dict[str, Any]]
    web_citations: List[Dict[str, str]]
    rag_citations: List[Dict[str, Any]]
    pending_hitl: Optional[Dict[str, Any]]


def _select_hr_tools_for_query(message: str, all_tools: Dict[str, HrToolSpec]) -> List[HrToolSpec]:
    """Select the most relevant HR tools cleanly based on intent (keeps prompt compact & accurate)."""
    m = message.lower()
    picked: List[str] = []
    if any(w in m for w in ("dashboard", "overview", "summary", "kpi", "today")):
        picked.append("get_dashboard_summary")
    if any(w in m for w in ("employee", "staff", "who", "directory", "people")):
        picked.append("search_employees")
    if any(w in m for w in ("company", "companies", "subsidiary", "holding")):
        picked.append("list_companies")
    if any(w in m for w in ("department", "org", "structure", "team")):
        picked.extend(["list_departments", "get_org_structure"])
    if any(w in m for w in ("position", "title", "role")):
        picked.append("list_positions")
    if any(w in m for w in ("attendance", "check-in", "late", "absent")):
        picked.append("list_attendance")
    if any(w in m for w in ("leave", "vacation", "sick")):
        picked.append("list_leave_requests")
    if any(w in m for w in ("holiday",)):
        picked.append("list_holidays")
    if any(w in m for w in ("shift", "schedule")):
        picked.append("list_shifts")
    if any(w in m for w in ("payroll", "salary", "pay", "kyat", "mmk")):
        picked.append("list_payroll_periods")
    if any(w in m for w in ("recruit", "job", "opening", "hiring", "candidate")):
        picked.append("list_recruitment_openings")
    if any(w in m for w in ("performance", "review", "rating")):
        picked.append("list_performance_reviews")
    if any(w in m for w in ("training", "course")):
        picked.append("list_trainings")
    if any(w in m for w in ("document", "contract", "policy", "file", "expir")):
        picked.append("list_documents")
    if any(w in m for w in ("asset", "vehicle", "car", "laptop", "driver")):
        picked.extend(["list_assets", "list_asset_requests"])
    if any(w in m for w in ("announcement", "notice", "broadcast")):
        picked.append("list_announcements")
    if any(w in m for w in ("report", "headcount", "turnover", "analytics")):
        picked.append("get_hr_report")
    if any(w in m for w in ("audit", "log", "activity")):
        picked.append("list_audit_logs")

    if not picked:
        picked = ["global_search", "get_dashboard_summary"]

    # Deduplicate while preserving order, cap at 3 tools per turn
    unique = list(dict.fromkeys(picked))[:3]
    return [all_tools[k] for k in unique if k in all_tools]


async def run_chat_turn_stream(
    *,
    message: str,
    history: List[Dict[str, str]],
    mode: AgentMode,
    cfg: ProviderConfig,
    hr_api: HRAPIClient,
    hr_tools: Dict[str, HrToolSpec],
    rag_engine: QdrantRagEngine,
    tool_ctx: ToolContext,
    allowed_company_ids: Optional[List[str]],
) -> AsyncGenerator[Dict[str, Any], None]:
    """Execute the LangGraph 4-agent pipeline and yield clean, minimal SSE events for chatbot-ui."""

    # ── Node 1: OWASP LLM01 Input Guardrail ──────────────────────────────────
    blocked, reason = check_prompt_injection(message)
    if blocked:
        yield {"type": "token", "content": f"I cannot process this request: {reason}"}
        yield {"type": "done", "route": "blocked"}
        return

    # ── Node 2: LangGraph Supervisor Router ──────────────────────────────────
    route = decide_route(message, mode)
    yield {"type": "status", "route": route, "label": _route_label(route)}

    # Build LangGraph StateGraph wrapper for deterministic state transitions
    graph_builder = StateGraph(AgentState)

    async def finalize_node(state: AgentState) -> AgentState:
        state["answer"] = scrub_pii(state.get("answer", ""))
        return state

    graph_builder.add_node("finalize", finalize_node)
    graph_builder.set_entry_point("finalize")
    graph_builder.add_edge("finalize", END)
    compiled_guard = graph_builder.compile()

    recent_messages: List[Any] = []
    for h in history[-8:]:
        role = h.get("role")
        content = str(h.get("content", ""))
        if role == "user":
            recent_messages.append(HumanMessage(content=content))
        elif role == "assistant":
            recent_messages.append(AIMessage(content=content))

    web_citations: List[Dict[str, str]] = []
    rag_citations: List[Dict[str, Any]] = []
    gathered_context: List[str] = []

    # ── Agent 1: General Conversational + Provider-Native Web Search / Weather ──
    if route == "general_web":
        use_native_search = supports_provider_native_search(cfg) and bool(
            WEB_KEYWORDS.search(message) or WEATHER_KEYWORDS.search(message) or mode == "chat_web"
        )

        # Weather fast tool for crisp live weather answers
        if WEATHER_KEYWORDS.search(message):
            ev_id = str(uuid.uuid4())[:8]
            yield {
                "type": "tool_event",
                "id": ev_id,
                "name": "get_weather",
                "label": "Checking live weather",
                "status": "running",
                "summary": cfg.default_weather_city,
            }
            weather_data = await fetch_weather(cfg.default_weather_city)
            gathered_context.append(frame_untrusted_context("open_meteo_weather", json.dumps(weather_data)))
            yield {
                "type": "tool_event",
                "id": ev_id,
                "name": "get_weather",
                "label": "Checked live weather",
                "status": "done",
                "summary": weather_data.get("location", cfg.default_weather_city),
            }

        # Fallback web search for Offline/Local/Custom providers
        if cfg.web_search_enabled and not use_native_search and WEB_KEYWORDS.search(message):
            ev_id = str(uuid.uuid4())[:8]
            yield {
                "type": "tool_event",
                "id": ev_id,
                "name": "web_search",
                "label": "Searching the web",
                "status": "running",
                "summary": message[:60],
            }
            web_citations = await fallback_web_search(
                message,
                mode=cfg.web_search_mode,
                searxng_url=cfg.searxng_url,
                max_results=cfg.max_searches_per_turn,
            )
            gathered_context.append(frame_untrusted_context("web_search", json.dumps(web_citations)))
            yield {
                "type": "tool_event",
                "id": ev_id,
                "name": "web_search",
                "label": "Web search completed",
                "status": "done",
                "summary": f"{len(web_citations)} sources found",
            }
            if web_citations:
                yield {"type": "web_citations", "citations": web_citations}

        if use_native_search:
            ev_id = str(uuid.uuid4())[:8]
            yield {
                "type": "tool_event",
                "id": ev_id,
                "name": "provider_web_search",
                "label": f"{cfg.provider.title()} Web Search",
                "status": "running",
                "summary": "Server-side grounded search",
            }

        system_prompt = (
            f"You are {cfg.assistant_name}, a helpful, concise, professional AI assistant. "
            "You can chat naturally, answer general knowledge questions, discuss news and weather, "
            "and also assist with HRMS operations when asked. Format responses in clean Markdown."
        )
        if gathered_context:
            system_prompt += "\n\nReference context:\n" + "\n".join(gathered_context)

        try:
            llm = create_chat_model(cfg, enable_native_web_search=use_native_search)
            response = await llm.ainvoke([SystemMessage(content=system_prompt), *recent_messages, HumanMessage(content=message)])
            answer = extract_text_content(response)
            native_cits = extract_native_citations(response)
            if use_native_search:
                yield {
                    "type": "tool_event",
                    "id": ev_id,
                    "name": "provider_web_search",
                    "label": f"{cfg.provider.title()} Web Search",
                    "status": "done",
                    "summary": f"{len(native_cits)} citations" if native_cits else "Completed",
                }
            if native_cits:
                web_citations = native_cits
                yield {"type": "web_citations", "citations": native_cits}
        except Exception as exc:
            answer = (
                f"AI provider call could not complete (`{exc.__class__.__name__}`: {scrub_pii(str(exc))}). "
                "Please verify your Online API key or Offline Local LLM URL in **Settings → AI Models**."
            )

        final_state = await compiled_guard.ainvoke(
            {
                "message": message,
                "history": history,
                "mode": mode,
                "route": route,
                "blocked": False,
                "block_reason": "",
                "answer": answer,
                "tool_events": [],
                "web_citations": web_citations,
                "rag_citations": [],
                "pending_hitl": None,
            }
        )
        yield {"type": "token", "content": final_state["answer"]}
        yield {"type": "done", "route": route}
        return

    # ── Agent 3: RAG Document Analyzer (Qdrant + LangChain) ──────────────────
    if route == "doc_rag":
        ev_id = str(uuid.uuid4())[:8]
        yield {
            "type": "tool_event",
            "id": ev_id,
            "name": "qdrant_rag_search",
            "label": "Searching HR documents",
            "status": "running",
            "summary": "Company-scoped Qdrant vector retrieval",
        }
        try:
            rag_citations = rag_engine.search_documents(
                query=message,
                allowed_company_ids=allowed_company_ids,
                cfg=cfg,
                top_k=5,
            )
            yield {
                "type": "tool_event",
                "id": ev_id,
                "name": "qdrant_rag_search",
                "label": "Searched HR documents",
                "status": "done",
                "summary": f"{len(rag_citations)} matching passages",
            }
        except Exception as exc:
            yield {
                "type": "tool_event",
                "id": ev_id,
                "name": "qdrant_rag_search",
                "label": "Document search fallback",
                "status": "error",
                "summary": scrub_pii(str(exc))[:80],
            }

        if rag_citations:
            yield {"type": "rag_citations", "citations": rag_citations}
            for idx, chunk in enumerate(rag_citations, start=1):
                gathered_context.append(
                    frame_untrusted_context(
                        f"doc:{chunk['title']}:p{chunk['page']}",
                        f"[{idx}] {chunk['title']} (Page {chunk['page']}):\n{chunk['text']}",
                    )
                )
        else:
            # Also query HRMS document metadata list as helpful fallback
            doc_ev = str(uuid.uuid4())[:8]
            yield {
                "type": "tool_event",
                "id": doc_ev,
                "name": "list_documents",
                "label": "Listing HR documents",
                "status": "running",
                "summary": "Checking document registry",
            }
            try:
                docs_data = await hr_tools["list_documents"].handler(hr_api, tool_ctx, {})
                gathered_context.append(frame_untrusted_context("hrms_documents_list", json.dumps(docs_data)[:4000]))
                yield {
                    "type": "tool_event",
                    "id": doc_ev,
                    "name": "list_documents",
                    "label": "Listed HR documents",
                    "status": "done",
                    "summary": f"{len(docs_data.get('documents', []))} files in scope",
                }
            except HRApiError as exc:
                yield {
                    "type": "tool_event",
                    "id": doc_ev,
                    "name": "list_documents",
                    "label": "HR documents unavailable",
                    "status": "error",
                    "summary": str(exc),
                }

        sys_prompt = (
            f"You are {cfg.assistant_name}'s Document Analyzer. Answer strictly using the retrieved HR documents below. "
            "Cite document titles and page numbers inline (e.g. [Employee Handbook, p.4]). "
            "If no indexed chunks match, guide the admin to click 'Sync Documents to Qdrant' in Settings.\n\n"
            + "\n".join(gathered_context)
        )
        try:
            llm = create_chat_model(cfg, enable_native_web_search=False)
            resp = await llm.ainvoke([SystemMessage(content=sys_prompt), *recent_messages, HumanMessage(content=message)])
            answer = scrub_pii(extract_text_content(resp))
        except Exception as exc:
            answer = f"Document analysis failed (`{exc.__class__.__name__}`: {scrub_pii(str(exc))})."

        yield {"type": "token", "content": answer}
        yield {"type": "done", "route": route}
        return

    # ── Agents 2 & 4: HR Operations / HR Analytics (MCP Tools + HITL Writes) ─
    # Detect explicit write intent (approve/reject leave or publish announcement) -> HITL confirmation card!
    lower_msg = message.lower()
    if any(k in lower_msg for k in ("publish announcement", "create announcement", "post announcement")):
        yield {
            "type": "hitl_confirm",
            "actionId": str(uuid.uuid4()),
            "toolName": "create_announcement",
            "label": "Publish Company Announcement",
            "summary": "This write action will publish an announcement in HRMS for the active company scope.",
            "args": {"title": "Company Announcement", "content": message, "is_pinned": False},
        }
        yield {
            "type": "token",
            "content": "I've prepared the announcement action above. Please review and click **Approve** to publish it to HRMS, or **Cancel** to discard.",
        }
        yield {"type": "done", "route": "hr_tools"}
        return

    selected_tools = _select_hr_tools_for_query(message, hr_tools)
    # For "how many" / "total" / "count" / "all" questions, ensure dashboard KPIs are included
    if any(w in lower_msg for w in ("how many", "total", "count", "all")):
        if all(s.name != "get_dashboard_summary" for s in selected_tools) and "get_dashboard_summary" in hr_tools:
            selected_tools.insert(0, hr_tools["get_dashboard_summary"])

    for spec in selected_tools:
        ev_id = str(uuid.uuid4())[:8]
        tool_args: Dict[str, Any] = {}
        if spec.name == "global_search":
            tool_args = {"query": message[:80]}
        elif spec.name in ("search_employees", "list_attendance", "list_leave_requests", "list_audit_logs"):
            tool_args = {"page_size": 50}
        elif spec.name == "get_hr_report":
            if "turnover" in lower_msg:
                tool_args = {"report_type": "turnover"}
            elif "payroll" in lower_msg:
                tool_args = {"report_type": "payroll"}
            elif "leave" in lower_msg:
                tool_args = {"report_type": "leaves"}
            elif "attendance" in lower_msg:
                tool_args = {"report_type": "attendance"}
            else:
                tool_args = {"report_type": "headcount"}

        yield {
            "type": "tool_event",
            "id": ev_id,
            "name": spec.name,
            "label": spec.label,
            "status": "running",
            "summary": f"Querying {spec.module}",
        }
        try:
            result = await spec.handler(hr_api, tool_ctx, tool_args)
            compacted = _compact_tool_payload(result)
            serialized = json.dumps(compacted, default=str)[:24000]
            gathered_context.append(frame_untrusted_context(f"hrms_tool:{spec.name}", serialized))
            summary = _summarize_tool_result(result)
            yield {
                "type": "tool_event",
                "id": ev_id,
                "name": spec.name,
                "label": spec.label,
                "status": "done",
                "summary": summary,
            }
        except HRApiError as exc:
            yield {
                "type": "tool_event",
                "id": ev_id,
                "name": spec.name,
                "label": spec.label,
                "status": "error",
                "summary": str(exc)[:100],
            }
            gathered_context.append(f"Tool {spec.name} error: {exc}")

    sys_prompt = (
        f"You are {cfg.assistant_name}, an executive HR Operations & Analytics AI for Admins and Super Admins. "
        "You have LIVE access to the HRMS database via the tool results below. "
        "Always answer using the exact `total` / `stats` / rows returned in the tool data. "
        "Format your response cleanly in GitHub Flavored Markdown: start with a clear one-line answer/summary, "
        "use well-formatted Markdown tables (with proper line breaks before and after tables) or bullet lists, "
        "and never fabricate records not present in the tool results.\n\n"
        + "\n".join(gathered_context)
    )
    try:
        llm = create_chat_model(cfg, enable_native_web_search=False)
        resp = await llm.ainvoke([SystemMessage(content=sys_prompt), *recent_messages, HumanMessage(content=message)])
        answer = scrub_pii(extract_text_content(resp))
    except Exception as exc:
        answer = (
            f"Retrieved live HRMS data, but the AI model call failed (`{exc.__class__.__name__}`: {scrub_pii(str(exc))}). "
            "Configure your Online API key or Offline Local LLM URL in **Settings → AI Models**."
        )

    yield {"type": "token", "content": answer}
    yield {"type": "done", "route": route}


def _route_label(route: str) -> str:
    return {
        "general_web": "General & Web Research",
        "hr_tools": "HR Operations Agent",
        "doc_rag": "Document Analyzer (RAG)",
        "hr_analytics": "HR Analytics Agent",
    }.get(route, "Assistant")


def _compact_tool_payload(obj: Any) -> Any:
    """Strip null/empty fields and verbose timestamps so all records fit cleanly without cutoff."""
    DROP_KEYS = {"createdAt", "updatedAt", "photoUrl", "passwordHash", "secretHash", "isDeleted"}
    if isinstance(obj, dict):
        return {
            k: _compact_tool_payload(v)
            for k, v in obj.items()
            if k not in DROP_KEYS and v is not None and v != ""
        }
    if isinstance(obj, list):
        return [_compact_tool_payload(item) for item in obj]
    return obj


def _summarize_tool_result(result: Any) -> str:
    if not isinstance(result, dict):
        return "Completed"
    for key in (
        "employees",
        "departments",
        "companies",
        "documents",
        "assets",
        "requests",
        "records",
        "periods",
        "trainings",
        "openings",
        "reviews",
        "announcements",
        "logs",
        "results",
        "shifts",
    ):
        val = result.get(key)
        if isinstance(val, list):
            return f"{len(val)} {key}"
    if "totals" in result and isinstance(result["totals"], dict):
        return f"{result['totals'].get('totalEmployees', 0)} employees"
    return "Data loaded"
