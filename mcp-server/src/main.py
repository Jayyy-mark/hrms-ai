"""Standalone MCP stdio entry point exposing all 24 HRMS tools."""
from __future__ import annotations

import os
from mcp.server.fastmcp import FastMCP

from src.hr_mcp.auth.oauth_client import OAuthClient
from src.hr_mcp.clients.hr_api_client import HRAPIClient
from src.hr_mcp.config import get_settings
from src.hr_mcp.tools.registry import ToolContext, build_hr_tools

mcp = FastMCP("hrms-mcp-server")
_settings = get_settings()
_oauth = OAuthClient(_settings)
_api = HRAPIClient(_settings, _oauth)
_tools = build_hr_tools()


def _register_all() -> None:
    for spec in _tools.values():
        def make_fn(tool_spec):
            async def _tool_fn(
                query: str = "",
                company_id: str = "",
                status: str = "",
                employee_id: str = "",
                report_type: str = "headcount",
            ):
                assertion = os.getenv("MCP_DELEGATED_USER_ASSERTION", "")
                ctx = ToolContext(
                    user_assertion=assertion,
                    company_id=company_id or None,
                    user_role="ADMIN",
                )
                return await tool_spec.handler(
                    _api,
                    ctx,
                    {
                        "query": query or None,
                        "status": status or None,
                        "employee_id": employee_id or None,
                        "report_type": report_type,
                    },
                )

            _tool_fn.__name__ = tool_spec.name
            _tool_fn.__doc__ = tool_spec.description
            return _tool_fn

        mcp.tool()(make_fn(spec))


_register_all()

if __name__ == "__main__":
    mcp.run()
