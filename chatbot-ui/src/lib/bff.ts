// Shared server-side helpers for chatbot-ui BFF routes -> Website & MCP Server.
export function getHrmsUrl(): string {
  return (process.env.HRMS_API_URL || "http://localhost:3000").replace(/\/+$/, "");
}

export function getMcpUrl(): string {
  return (process.env.MCP_SERVER_URL || "http://localhost:8000").replace(/\/+$/, "");
}

/**
 * Exchange the authenticated Admin/SuperAdmin's Website Bearer JWT for a fresh
 * short-lived signed Delegated User Assertion from Website (/api/mcp/assertion).
 */
export async function getDelegatedAssertion(
  userToken: string,
  companyId?: string | null
): Promise<{ ok: true; assertion: string } | { ok: false; status: number; error: string; maintenance?: boolean }> {
  const res = await fetch(`${getHrmsUrl()}/api/mcp/assertion`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({ companyId: companyId ?? null }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: data.error || "Authorization failed",
      maintenance: Boolean(data.maintenance),
    };
  }
  return { ok: true, assertion: String(data.assertion) };
}
