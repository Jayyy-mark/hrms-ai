// My Profile API — self-service read + limited self-update.
// The session user may not be linked to an Employee record; in that case
// `employee` is null and PATCH is rejected (contact fields live on Employee).
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSession, logAudit } from "@/lib/auth";

// ─── Shapes ──────────────────────────────────────────────────────────

const userSelect = {
  name: true,
  nameMy: true,
  email: true,
  role: true,
  lastLoginAt: true,
  employeeId: true,
} as const;

const employeeSelect = {
  employeeNo: true,
  firstName: true,
  lastName: true,
  fullNameMy: true,
  email: true,
  phone: true,
  address: true,
  photoUrl: true,
  joinDate: true,
  baseSalary: true,
  status: true,
  employmentType: true,
  emergencyContact: true,
  emergencyPhone: true,
  department: { select: { name: true, nameMy: true } },
  position: { select: { title: true, titleMy: true } },
} as const;

type EmployeePublic = {
  employeeNo: string;
  firstName: string;
  lastName: string;
  fullNameMy: string | null;
  email: string;
  phone: string | null;
  address: string | null;
  photoUrl: string | null;
  joinDate: Date;
  baseSalary: number;
  status: string;
  employmentType: string;
  emergencyContact: string | null;
  emergencyPhone: string | null;
  department: { name: string; nameMy: string | null } | null;
  position: { title: string; titleMy: string | null } | null;
};

// ─── Helpers ─────────────────────────────────────────────────────────

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

// NOTE (zod v4): never chain .transform() after .optional()/.nullable() — the
// transform runs even for undefined inputs. Validation stays inside zod
// (via .nullish()); normalization happens in toNullable() below.

// photoUrl must be an app-relative image path: starts with "/" (e.g. "/uploads/xxx.png").
const photoUrlSchema = z
  .string()
  .trim()
  .max(500, "Photo URL is too long.")
  .refine((v) => v === "" || v.startsWith("/"), { message: "Photo URL must start with '/'." })
  .refine((v) => !v.includes(".."), { message: "Invalid photo URL." });

const profileUpdateSchema = z.object({
  phone: z.string().trim().max(50).nullish(),
  address: z.string().trim().max(2000).nullish(),
  emergencyContact: z.string().trim().max(200).nullish(),
  emergencyPhone: z.string().trim().max(50).nullish(),
  photoUrl: photoUrlSchema.nullish(),
});

type ProfileUpdateData = z.infer<typeof profileUpdateSchema>;

// undefined → field untouched (caller skips it); null / "" → cleared; else keep value.
function toNullable(v: string | null): string | null {
  return v === null || v.length === 0 ? null : v;
}

// ─── GET /api/profile ────────────────────────────────────────────────

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: userSelect,
  });
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let employee: EmployeePublic | null = null;
  if (user.employeeId) {
    const found = await db.employee.findUnique({
      where: { id: user.employeeId },
      select: { ...employeeSelect, isDeleted: true },
    });
    if (found) {
      const { isDeleted, ...employeePublic } = found;
      if (!isDeleted) employee = employeePublic;
    }
  }

  return NextResponse.json({
    user: {
      name: user.name,
      nameMy: user.nameMy,
      email: user.email,
      role: user.role,
      lastLoginAt: user.lastLoginAt,
    },
    employee,
  });
}

// ─── PATCH /api/profile ──────────────────────────────────────────────

export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.employeeId) {
    return NextResponse.json(
      { error: "Your account is not linked to an employee record." },
      { status: 400 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }

  const employee = await db.employee.findUnique({
    where: { id: session.employeeId },
    select: { id: true, employeeNo: true, isDeleted: true },
  });
  if (!employee || employee.isDeleted) {
    return NextResponse.json({ error: "Employee record not found." }, { status: 400 });
  }

  // Only the fields explicitly present in the request are updated.
  const data: Partial<
    Record<"phone" | "address" | "emergencyContact" | "emergencyPhone" | "photoUrl", string | null>
  > = {};
  const d: ProfileUpdateData = parsed.data;
  if (d.phone !== undefined) data.phone = toNullable(d.phone);
  if (d.address !== undefined) data.address = toNullable(d.address);
  if (d.emergencyContact !== undefined) data.emergencyContact = toNullable(d.emergencyContact);
  if (d.emergencyPhone !== undefined) data.emergencyPhone = toNullable(d.emergencyPhone);
  if (d.photoUrl !== undefined) data.photoUrl = toNullable(d.photoUrl);

  const updated = await db.employee.update({
    where: { id: employee.id },
    data,
    select: employeeSelect,
  });

  await logAudit({
    userId: session.userId,
    userName: session.name,
    action: "UPDATE",
    entity: "Employee",
    entityId: employee.id,
    detail: `Self-service profile update for ${employee.employeeNo} (fields: ${Object.keys(data).join(", ")})`,
  });

  return NextResponse.json({ employee: updated });
}
