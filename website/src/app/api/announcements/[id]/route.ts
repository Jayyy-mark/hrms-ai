// Announcement detail API — update + delete (management roles only)
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const announcementUpdateSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").optional(),
  titleMy: z.string().trim().transform((v) => v || null).nullable().optional(),
  content: z.string().trim().min(1, "Content is required").optional(),
  contentMy: z.string().trim().transform((v) => v || null).nullable().optional(),
  isPinned: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

// PATCH /api/announcements/:id — partial update (incl. isPinned / isActive toggles)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.announcement.findUnique({ where: { id }, select: { id: true, title: true } });
  if (!existing) {
    return NextResponse.json({ error: "Announcement not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = announcementUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  try {
    const announcement = await db.announcement.update({
      where: { id },
      data,
      include: { createdBy: { select: { name: true } } },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "Announcement",
      entityId: id,
      detail: `Updated announcement "${announcement.title}"`,
    });

    return NextResponse.json({ announcement });
  } catch (e) {
    console.error("announcements api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

// DELETE /api/announcements/:id
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const announcement = await db.announcement.findUnique({ where: { id }, select: { id: true, title: true } });
  if (!announcement) {
    return NextResponse.json({ error: "Announcement not found" }, { status: 404 });
  }

  try {
    await db.announcement.delete({ where: { id } });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "Announcement",
      entityId: id,
      detail: `Deleted announcement "${announcement.title}"`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("announcements api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
