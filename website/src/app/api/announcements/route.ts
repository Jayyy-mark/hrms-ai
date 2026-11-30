// Announcements API — list + create
// GET: any authenticated user (EMPLOYEE/MANAGER see active only; management sees all)
// POST: SUPER_ADMIN / ADMIN / HR
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/auth";
import { canManage, companyEntityScopeWhere, requireApiAccess } from "@/lib/guard";

const announcementCreateSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters"),
  titleMy: z.string().trim().optional().nullable().transform((v) => v || null),
  content: z.string().trim().min(1, "Content is required"),
  contentMy: z.string().trim().optional().nullable().transform((v) => v || null),
  isPinned: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

// GET /api/announcements — pinned first, then newest (RBAC + company scoped)
export async function GET(req: NextRequest) {
  const { ctx, scope, error } = await requireApiAccess(req, "announcements", "view");
  if (error) return error;

  const canSeeAll = canManage(ctx, "announcements");
  const scopeWhere = companyEntityScopeWhere(scope);

  const announcements = await db.announcement.findMany({
    where: canSeeAll ? scopeWhere : { ...scopeWhere, isActive: true },
    orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
    include: { createdBy: { select: { name: true } } },
  });

  return NextResponse.json({ announcements });
}

// POST /api/announcements — publish a new announcement
export async function POST(req: NextRequest) {
  const { ctx, scope, error } = await requireApiAccess(req, "announcements", "create");
  if (error) return error;
  const session = ctx.session;

  const body = await req.json().catch(() => null);
  const parsed = announcementCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  try {
    const announcement = await db.announcement.create({
      data: {
        title: data.title,
        titleMy: data.titleMy,
        content: data.content,
        contentMy: data.contentMy,
        isPinned: data.isPinned,
        isActive: data.isActive,
        companyId: scope.companyId ?? ctx.companyId,
        createdById: session.userId,
      },
      include: { createdBy: { select: { name: true } } },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "Announcement",
      entityId: announcement.id,
      detail: `Published announcement "${announcement.title}"`,
    });

    return NextResponse.json({ announcement }, { status: 201 });
  } catch (e) {
    console.error("announcements api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
