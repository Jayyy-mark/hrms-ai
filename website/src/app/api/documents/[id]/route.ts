// Document detail API — update + soft delete
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const DOCUMENT_CATEGORIES = ["CONTRACT", "ID", "CERTIFICATE", "POLICY", "OTHER"] as const;

// Optional "YYYY-MM-DD" (or ISO) date string -> Date | null
const dateField = z
  .string()
  .trim()
  .refine((v) => v === "" || !Number.isNaN(new Date(v).getTime()), "Invalid date")
  .transform((v) => (v === "" ? null : new Date(v)))
  .nullable()
  .optional();

const optionalText = z
  .string()
  .trim()
  .transform((v) => v || null)
  .nullable()
  .optional();

const documentUpdateSchema = z.object({
  title: z.string().trim().min(1, "Title is required").optional(),
  category: z.enum(DOCUMENT_CATEGORIES).optional(),
  employeeId: optionalText,
  expiresAt: dateField,
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

// PATCH /api/documents/:id — manage roles only
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.documentFile.findFirst({
    where: { id, isDeleted: false },
    select: { id: true, title: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = documentUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  if (data.employeeId) {
    const employee = await db.employee.findFirst({
      where: { id: data.employeeId, isDeleted: false },
      select: { id: true },
    });
    if (!employee) {
      return NextResponse.json({ error: "Employee not found" }, { status: 400 });
    }
  }

  try {
    const document = await db.documentFile.update({
      where: { id },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.employeeId !== undefined ? { employeeId: data.employeeId } : {}),
        ...(data.expiresAt !== undefined ? { expiresAt: data.expiresAt } : {}),
      },
      include: {
        employee: {
          select: { id: true, employeeNo: true, firstName: true, lastName: true, fullNameMy: true },
        },
      },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "DocumentFile",
      entityId: id,
      detail: `Updated document "${document.title}"`,
    });

    return NextResponse.json({ document });
  } catch (e) {
    console.error("documents api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

// DELETE /api/documents/:id — soft delete (isDeleted = true)
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.documentFile.findFirst({
    where: { id, isDeleted: false },
    select: { id: true, title: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  try {
    await db.documentFile.update({
      where: { id },
      data: { isDeleted: true },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "DocumentFile",
      entityId: id,
      detail: `Deleted document "${existing.title}"`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("documents api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
