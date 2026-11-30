import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { canManage, employeeRelationScopeWhere, requireApiAccess } from "@/lib/guard";
import { ATTENDANCE_STATUSES } from "@/lib/constants";
import {
  yangonMidnightFromInput,
  yangonMidnightUtc,
  yangonNow,
  yangonTodayMidnightUtc,
} from "@/lib/yangon-time";

function intParam(value: string | null, fallback: number): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

// Resolve a query param ("2025-06-01" or full ISO) to the Yangon-midnight UTC
// instant of that day. Falls back to start of the Yangon month / Yangon today.
function dayBoundary(value: string | null, fallback: "monthStart" | "today"): Date {
  if (value) {
    const fromInput = yangonMidnightFromInput(value);
    if (fromInput) return fromInput;
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return yangonMidnightUtc(parsed);
  }
  const now = yangonNow();
  if (fallback === "monthStart") {
    return new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1) - 6.5 * 3600000);
  }
  return yangonTodayMidnightUtc();
}

// GET /api/attendance — paginated records with RBAC + 3-tier scoping.
export async function GET(request: NextRequest) {
  const { ctx, scope, error } = await requireApiAccess(request, "attendance", "view");
  if (error) return error;

  const sp = request.nextUrl.searchParams;
  const page = intParam(sp.get("page"), 1);
  const pageSize = Math.min(100, intParam(sp.get("pageSize"), 20));
  const mineOnly = sp.get("mine") === "1" || sp.get("mine") === "true";

  const canViewTeam = (ctx.tier !== "DEPARTMENT" || canManage(ctx, "attendance") || ctx.role === "MANAGER") && !mineOnly;
  let employeeId: string | undefined;
  if (canViewTeam) {
    const param = sp.get("employeeId");
    employeeId = param && param !== "all" ? param : undefined;
  } else {
    employeeId = ctx.employeeId ?? undefined;
  }

  if (!canViewTeam && !employeeId) {
    return NextResponse.json({ records: [], total: 0, page, pageSize });
  }

  const from = dayBoundary(sp.get("from"), "monthStart");
  const to = dayBoundary(sp.get("to"), "today");

  const statusParam = sp.get("status");
  const status =
    statusParam && (ATTENDANCE_STATUSES as readonly string[]).includes(statusParam)
      ? statusParam
      : undefined;

  const where = {
    ...(canViewTeam ? employeeRelationScopeWhere(scope) : {}),
    ...(employeeId ? { employeeId } : {}),
    date: { gte: from, lte: to },
    ...(status ? { status } : {}),
  };

  const [records, total] = await Promise.all([
    db.attendance.findMany({
      where,
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, fullNameMy: true, employeeNo: true },
        },
      },
      orderBy: [{ date: "desc" }, { employee: { employeeNo: "asc" } }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.attendance.count({ where }),
  ]);

  return NextResponse.json({ records, total, page, pageSize });
}
