// OpenSearch REST client for high-performance, RBAC & 3-tier company/department-scoped
// global search and data-page filtering. Degrades gracefully to Prisma when unconfigured.
import type { ModuleKey } from "@/lib/permissions";
import type { CompanyScope } from "@/lib/guard";

export const GLOBAL_INDEX = "hrms_global_v1";

export type SearchEntityType =
  | "employee"
  | "company"
  | "department"
  | "position"
  | "document"
  | "asset"
  | "asset_request"
  | "leave_request"
  | "announcement"
  | "job_opening"
  | "candidate"
  | "training"
  | "payroll_period"
  | "shift";

export type IndexedSearchDoc = {
  id: string;
  entity_type: SearchEntityType;
  module_key: ModuleKey;
  company_id: string | null;
  department_id: string | null;
  employee_id: string | null;
  title: string;
  title_my?: string | null;
  subtitle?: string | null;
  body?: string | null;
  href: string;
  updated_at: string;
};

export type GlobalSearchHit = {
  type: SearchEntityType;
  id: string;
  title: string;
  subtitle: string | null;
  href: string;
  module: ModuleKey;
};

function getOpenSearchConfig() {
  const baseUrl = process.env.OPENSEARCH_URL?.trim().replace(/\/+$/, "") || "";
  const username = process.env.OPENSEARCH_USERNAME?.trim() || "";
  const password = process.env.OPENSEARCH_PASSWORD?.trim() || "";
  return { baseUrl, username, password, configured: Boolean(baseUrl) };
}

function buildHeaders(): Record<string, string> {
  const cfg = getOpenSearchConfig();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cfg.username && cfg.password) {
    headers.Authorization = `Basic ${Buffer.from(`${cfg.username}:${cfg.password}`).toString("base64")}`;
  }
  return headers;
}

async function osFetch(path: string, init: RequestInit = {}): Promise<Response | null> {
  const cfg = getOpenSearchConfig();
  if (!cfg.configured) return null;
  try {
    return await fetch(`${cfg.baseUrl}${path}`, {
      ...init,
      headers: { ...buildHeaders(), ...(init.headers as Record<string, string> | undefined) },
      signal: AbortSignal.timeout(3500),
    });
  } catch {
    return null;
  }
}

export async function ensureSearchIndex(): Promise<boolean> {
  const head = await osFetch(`/${GLOBAL_INDEX}`, { method: "HEAD" });
  if (!head) return false;
  if (head.ok) return true;

  const res = await osFetch(`/${GLOBAL_INDEX}`, {
    method: "PUT",
    body: JSON.stringify({
      settings: {
        number_of_shards: 1,
        number_of_replicas: 0,
      },
      mappings: {
        properties: {
          id: { type: "keyword" },
          entity_type: { type: "keyword" },
          module_key: { type: "keyword" },
          company_id: { type: "keyword" },
          department_id: { type: "keyword" },
          employee_id: { type: "keyword" },
          title: { type: "text", fields: { keyword: { type: "keyword" } } },
          title_my: { type: "text" },
          subtitle: { type: "text" },
          body: { type: "text" },
          href: { type: "keyword", index: false },
          updated_at: { type: "date" },
        },
      },
    }),
  });
  return Boolean(res?.ok);
}

export async function indexSearchDoc(doc: IndexedSearchDoc): Promise<void> {
  const docId = `${doc.entity_type}:${doc.id}`;
  await osFetch(`/${GLOBAL_INDEX}/_doc/${encodeURIComponent(docId)}`, {
    method: "PUT",
    body: JSON.stringify(doc),
  });
}

export async function deleteSearchDoc(entityType: SearchEntityType, id: string): Promise<void> {
  const docId = `${entityType}:${id}`;
  await osFetch(`/${GLOBAL_INDEX}/_doc/${encodeURIComponent(docId)}`, {
    method: "DELETE",
  });
}

export async function bulkIndexSearchDocs(docs: IndexedSearchDoc[]): Promise<{ ok: boolean; count: number }> {
  if (docs.length === 0) return { ok: true, count: 0 };
  const ready = await ensureSearchIndex();
  if (!ready) return { ok: false, count: 0 };

  const lines: string[] = [];
  for (const doc of docs) {
    lines.push(JSON.stringify({ index: { _index: GLOBAL_INDEX, _id: `${doc.entity_type}:${doc.id}` } }));
    lines.push(JSON.stringify(doc));
  }
  const body = `${lines.join("\n")}\n`;

  const res = await osFetch(`/_bulk?refresh=true`, {
    method: "POST",
    headers: { "Content-Type": "application/x-ndjson" },
    body,
  });
  return { ok: Boolean(res?.ok), count: res?.ok ? docs.length : 0 };
}

/**
 * Execute an RBAC + 3-tier company/department-scoped global search against OpenSearch.
 * Returns null if OpenSearch is not configured or unreachable (caller falls back to Prisma).
 */
export async function queryOpenSearch(params: {
  q: string;
  allowedModules: ModuleKey[];
  scope: CompanyScope;
  entityTypes?: SearchEntityType[];
  limit?: number;
}): Promise<GlobalSearchHit[] | null> {
  const { q, allowedModules, scope, entityTypes, limit = 25 } = params;
  if (scope.denied || allowedModules.length === 0) return [];

  const filters: Record<string, unknown>[] = [{ terms: { module_key: allowedModules } }];

  if (entityTypes && entityTypes.length > 0) {
    filters.push({ terms: { entity_type: entityTypes } });
  }

  // Enforce 3-tier isolation inside OpenSearch query filter
  if (scope.tier === "DEPARTMENT") {
    const deptOr: Record<string, unknown>[] = [];
    if (scope.departmentId) deptOr.push({ term: { department_id: scope.departmentId } });
    if (scope.employeeId) deptOr.push({ term: { employee_id: scope.employeeId } });
    // Company-wide announcements/shifts/holidays visible to staff in their company
    if (scope.companyIds && scope.companyIds.length > 0) {
      deptOr.push({
        bool: {
          must: [
            { terms: { entity_type: ["announcement", "shift", "company"] } },
            { terms: { company_id: scope.companyIds } },
          ],
        },
      });
    }
    filters.push({ bool: { should: deptOr, minimum_should_match: 1 } });
  } else if (scope.companyIds !== null) {
    if (scope.companyIds.length === 0) return [];
    filters.push({ terms: { company_id: scope.companyIds } });
  }

  const res = await osFetch(`/${GLOBAL_INDEX}/_search`, {
    method: "POST",
    body: JSON.stringify({
      size: Math.min(50, Math.max(1, limit)),
      query: {
        bool: {
          must: [
            {
              multi_match: {
                query: q,
                fields: ["title^4", "title_my^3", "subtitle^2", "body"],
                type: "bool_prefix",
              },
            },
          ],
          filter: filters,
        },
      },
    }),
  });

  if (!res || !res.ok) return null;

  const json = (await res.json()) as {
    hits?: {
      hits?: Array<{
        _source?: IndexedSearchDoc;
      }>;
    };
  };

  const hits = json.hits?.hits ?? [];
  return hits
    .map((h) => h._source)
    .filter((s): s is IndexedSearchDoc => Boolean(s))
    .map((s) => ({
      type: s.entity_type,
      id: s.id,
      title: s.title,
      subtitle: s.subtitle ?? null,
      href: s.href,
      module: s.module_key,
    }));
}
