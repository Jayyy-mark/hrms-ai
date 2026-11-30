"""Complete MCP Tool Registry covering all 17 HRMS modules with strict schemas & HITL write flags."""
from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Callable, Coroutine, Dict, List, Optional

if TYPE_CHECKING:
    from src.hr_mcp.clients.hr_api_client import HRAPIClient


@dataclass(frozen=True)
class ToolContext:
    user_assertion: str
    company_id: Optional[str]
    user_role: str


@dataclass(frozen=True)
class HrToolSpec:
    name: str
    label: str
    module: str
    description: str
    is_write: bool
    parameters: Dict[str, Any]
    handler: Callable[[HRAPIClient, ToolContext, Dict[str, Any]], Coroutine[Any, Any, Any]]


def _cap_limit(val: Any, default: int = 20, maximum: int = 50) -> int:
    try:
        return max(1, min(maximum, int(val)))
    except Exception:
        return default


def build_hr_tools() -> Dict[str, HrToolSpec]:
    """Return all 24 production HRMS tools spanning every website module."""

    async def global_search(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/search", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
            params={"q": str(args.get("query", "")).strip()[:120]},
        )

    async def get_dashboard_summary(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/dashboard", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
        )

    async def list_companies(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/companies", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
        )

    async def list_departments(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/departments", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
        )

    async def get_org_structure(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/org-structure", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
        )

    async def list_positions(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/positions", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
        )

    async def search_employees(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/employees", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
            params={
                "q": args.get("query"),
                "departmentId": args.get("department_id"),
                "status": args.get("status"),
                "employmentType": args.get("employment_type"),
                "page": args.get("page", 1),
                "pageSize": _cap_limit(args.get("page_size", 15)),
            },
        )

    async def get_employee_detail(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        emp_id = str(args.get("employee_id", "")).strip()
        return await api.request(
            "GET", f"/api/employees/{emp_id}", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
        )

    async def list_attendance(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/attendance", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
            params={
                "from": args.get("from_date"),
                "to": args.get("to_date"),
                "status": args.get("status"),
                "employeeId": args.get("employee_id"),
                "pageSize": _cap_limit(args.get("page_size", 25)),
            },
        )

    async def list_leave_requests(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/leave/requests", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
            params={
                "status": args.get("status"),
                "employeeId": args.get("employee_id"),
                "pageSize": _cap_limit(args.get("page_size", 20)),
            },
        )

    async def review_leave_request(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        req_id = str(args.get("request_id", "")).strip()
        return await api.request(
            "PATCH", f"/api/leave/requests/{req_id}", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
            json_body={"status": args.get("decision"), "reviewNote": args.get("note", "")},
        )

    async def list_holidays(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/holidays", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
        )

    async def list_shifts(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/shifts", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
        )

    async def list_payroll_periods(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/payroll/periods", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
        )

    async def list_recruitment_openings(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/recruitment/openings", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
        )

    async def list_performance_reviews(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/performance", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
            params={"employeeId": args.get("employee_id")},
        )

    async def list_trainings(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/training", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
        )

    async def list_documents(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/documents", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
            params={"category": args.get("category"), "q": args.get("query"), "employeeId": args.get("employee_id")},
        )

    async def list_assets(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/assets", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
            params={"status": args.get("status"), "category": args.get("category"), "q": args.get("query")},
        )

    async def list_asset_requests(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/asset-requests", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
            params={"status": args.get("status"), "category": args.get("category"), "q": args.get("query")},
        )

    async def list_announcements(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/announcements", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
        )

    async def create_announcement(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "POST", "/api/announcements", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
            json_body={
                "title": str(args.get("title", "")).strip(),
                "content": str(args.get("content", "")).strip(),
                "isPinned": bool(args.get("is_pinned", False)),
                "isActive": True,
            },
        )

    async def get_hr_report(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        report_type = str(args.get("report_type", "headcount")).lower()
        allowed = {"headcount", "attendance", "leaves", "payroll", "turnover"}
        if report_type not in allowed:
            report_type = "headcount"
        return await api.request(
            "GET", f"/api/reports/{report_type}", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
        )

    async def list_audit_logs(api: HRAPIClient, ctx: ToolContext, args: Dict[str, Any]):
        return await api.request(
            "GET", "/api/audit-logs", user_assertion=ctx.user_assertion, company_id=ctx.company_id,
            params={
                "entity": args.get("entity"),
                "action": args.get("action"),
                "q": args.get("query"),
                "pageSize": _cap_limit(args.get("page_size", 20)),
            },
        )

    specs: List[HrToolSpec] = [
        HrToolSpec("global_search", "Global HRMS Search", "search", "Search across all HRMS modules (employees, departments, documents, assets, announcements, trainings, payroll) within active company scope.", False, {"query": "string"}, global_search),
        HrToolSpec("get_dashboard_summary", "Dashboard Overview", "dashboard", "Get live HR KPIs: headcount, attendance today, pending leaves, upcoming holidays, recent hires.", False, {}, get_dashboard_summary),
        HrToolSpec("list_companies", "List Companies", "companies", "List companies and holding/subsidiary hierarchy in scope.", False, {}, list_companies),
        HrToolSpec("list_departments", "List Departments", "departments", "List departments with headcount and company info.", False, {}, list_departments),
        HrToolSpec("get_org_structure", "Org Structure", "departments", "Get full company and department org tree.", False, {}, get_org_structure),
        HrToolSpec("list_positions", "List Positions", "positions", "List job positions and levels.", False, {}, list_positions),
        HrToolSpec("search_employees", "Search Employees", "employees", "Search employees by name, email, employeeNo, department, status, or employment type.", False, {"query": "optional string", "status": "optional string", "department_id": "optional string", "page_size": "optional int (max 50)"}, search_employees),
        HrToolSpec("get_employee_detail", "Employee Profile", "employees", "Get detailed profile for a specific employee ID (PII redacted).", False, {"employee_id": "string"}, get_employee_detail),
        HrToolSpec("list_attendance", "Attendance Records", "attendance", "Query attendance records by date range (YYYY-MM-DD), status, or employee.", False, {"from_date": "optional YYYY-MM-DD", "to_date": "optional YYYY-MM-DD", "status": "optional PRESENT|LATE|ABSENT|ON_LEAVE", "employee_id": "optional string"}, list_attendance),
        HrToolSpec("list_leave_requests", "Leave Requests", "leave", "List employee leave requests filtered by status or employee.", False, {"status": "optional PENDING|APPROVED|REJECTED", "employee_id": "optional string"}, list_leave_requests),
        HrToolSpec("review_leave_request", "Approve/Reject Leave", "leave", "Approve or reject a pending leave request (requires human confirmation).", True, {"request_id": "string", "decision": "APPROVED|REJECTED", "note": "optional string"}, review_leave_request),
        HrToolSpec("list_holidays", "Public Holidays", "leave", "List active company/public holidays.", False, {}, list_holidays),
        HrToolSpec("list_shifts", "Work Shifts", "shifts", "List configured work shifts and schedules.", False, {}, list_shifts),
        HrToolSpec("list_payroll_periods", "Payroll Periods", "payroll", "List payroll periods, statuses, payslip counts, and net totals.", False, {}, list_payroll_periods),
        HrToolSpec("list_recruitment_openings", "Job Openings", "recruitment", "List open/closed recruitment job openings and candidate counts.", False, {}, list_recruitment_openings),
        HrToolSpec("list_performance_reviews", "Performance Reviews", "performance", "List employee performance reviews and ratings.", False, {"employee_id": "optional string"}, list_performance_reviews),
        HrToolSpec("list_trainings", "Training Programs", "training", "List training courses, schedules, and enrollment counts.", False, {}, list_trainings),
        HrToolSpec("list_documents", "HR Documents", "documents", "List HR documents (contracts, policies, IDs, certificates) with expiry metadata.", False, {"category": "optional CONTRACT|ID|CERTIFICATE|POLICY|OTHER", "query": "optional string"}, list_documents),
        HrToolSpec("list_assets", "Company Assets", "assets", "List company assets (vehicles, electronics, furniture) and assignment status.", False, {"status": "optional AVAILABLE|ASSIGNED|MAINTENANCE", "category": "optional string", "query": "optional string"}, list_assets),
        HrToolSpec("list_asset_requests", "Asset & Vehicle Requests", "assetRequests", "List employee vehicle/asset requests and live fleet availability.", False, {"status": "optional PENDING|APPROVED|REJECTED", "query": "optional string"}, list_asset_requests),
        HrToolSpec("list_announcements", "Announcements", "announcements", "List company announcements.", False, {}, list_announcements),
        HrToolSpec("create_announcement", "Publish Announcement", "announcements", "Publish a new company announcement (requires human confirmation).", True, {"title": "string", "content": "string", "is_pinned": "optional bool"}, create_announcement),
        HrToolSpec("get_hr_report", "HR Analytics Report", "reports", "Run HR analytics report: headcount, attendance, leaves, payroll, or turnover.", False, {"report_type": "headcount|attendance|leaves|payroll|turnover"}, get_hr_report),
        HrToolSpec("list_audit_logs", "Audit Trail", "auditLogs", "Inspect recent system audit logs.", False, {"entity": "optional string", "action": "optional string", "query": "optional string"}, list_audit_logs),
    ]

    return {s.name: s for s in specs}
