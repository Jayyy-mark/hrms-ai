// Audit Logs API — paginated, filterable trail for SUPER_ADMIN / ADMIN.
import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { containsText, db } from "@/lib/db";
import { companyEntityScopeWhere, requireApiAccess } from "@/lib/guard";
import { yangonMidnightFromInput } from "@/lib/yangon-time";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

export async function GET(req: NextRequest) {
  const { scope, error } = await requireApiAccess(req, "auditLogs", "view");
  if (error) return error;

  const sp = req.nextUrl.searchParams;

  const rawPage = Number(sp.get("page"));
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const rawPageSize = Number(sp.get("pageSize"));
  const pageSize =
    Number.isFinite(rawPageSize) && rawPageSize >= 1
      ? Math.min(Math.floor(rawPageSize), MAX_PAGE_SIZE)
      : DEFAULT_PAGE_SIZE;

  const entity = sp.get("entity")?.trim() || "";
  const action = sp.get("action")?.trim() || "";
  const q = sp.get("q")?.trim() || "";
  const fromInput = sp.get("from")?.trim() || "";
  const toInput = sp.get("to")?.trim() || "";

  const where: Prisma.AuditLogWhereInput = {
    ...(companyEntityScopeWhere(scope) as Prisma.AuditLogWhereInput),
  };

  if (entity) where.entity = entity;
  if (action) where.action = action;
  if (q) where.userName = containsText(q);

  // from/to are Yangon calendar days ("YYYY-MM-DD"); "to" is inclusive.
  const createdAt: { gte?: Date; lt?: Date } = {};
  const from = fromInput ? yangonMidnightFromInput(fromInput) : null;
  if (from) createdAt.gte = from;
  const to = toInput ? yangonMidnightFromInput(toInput) : null;
  if (to) createdAt.lt = new Date(to.getTime() + 24 * 3600000);
  if (createdAt.gte || createdAt.lt) where.createdAt = createdAt;

  const [logs, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        userName: true,
        action: true,
        entity: true,
        entityId: true,
        detail: true,
        ip: true,
        createdAt: true,
      },
    }),
    db.auditLog.count({ where }),
  ]);

  return NextResponse.json({ logs, total, page, pageSize });
}
