"""Pure-Python supervisor routing logic for the 4-Agent LangGraph Orchestrator."""
from __future__ import annotations

import re
from typing import Literal

AgentMode = Literal["auto", "chat_web", "hr_tools", "doc_rag"]

HR_KEYWORDS = re.compile(
    r"\b("
    r"employees?|staffs?|departments?|compan(?:y|ies)|subsidiar(?:y|ies)|"
    r"payrolls?|salar(?:y|ies)|payslips?|attendance|check.?in|late|absent|"
    r"leaves?|holidays?|shifts?|schedules?|recruit(?:ment)?|candidates?|interviews?|"
    r"openings?|positions?|performance|reviews?|trainings?|courses?|"
    r"assets?|vehicles?|cars?|drivers?|announcements?|audits?|logs?|"
    r"headcount|turnover|org(?:anization)?|users?|roles?|hr|hrms|how\s+many"
    r")\b",
    re.I,
)
RAG_KEYWORDS = re.compile(
    r"\b(documents?|polic(?:y|ies)|handbooks?|contracts?|pdfs?|clauses?|compliance|procedures?|manuals?|certificates?|rag|analyze\s+file)\b",
    re.I,
)
ANALYTICS_KEYWORDS = re.compile(
    r"\b(reports?|analytics|trends?|summar(?:y|ies)|kpis?|dashboards?|turnover|headcount|statistics|compare)\b",
    re.I,
)
WEATHER_KEYWORDS = re.compile(r"\b(weather|temperature|rain|forecast|humidity)\b", re.I)
WEB_KEYWORDS = re.compile(
    r"\b(news|latest|today|current|price|exchange\s+rate|search\s+web|who\s+won|headlines)\b",
    re.I,
)


def decide_route(message: str, mode: AgentMode) -> str:
    if mode == "chat_web":
        return "general_web"
    if mode == "hr_tools":
        return "hr_tools"
    if mode == "doc_rag":
        return "doc_rag"
    if RAG_KEYWORDS.search(message):
        return "doc_rag"
    if ANALYTICS_KEYWORDS.search(message) and HR_KEYWORDS.search(message):
        return "hr_analytics"
    if HR_KEYWORDS.search(message):
        return "hr_tools"
    return "general_web"
