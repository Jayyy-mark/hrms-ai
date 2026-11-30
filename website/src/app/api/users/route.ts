// Users API — user management (SUPER_ADMIN only).
// GET  /api/users — full user list with role info & module permissions
// POST /api/users — create a user account (optionally linked to an employee)
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import { parsePermissions } from "@/lib/permissions";
import { ensureSystemRoles, isValidRoleKey } from "@/lib/roles";

const createSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(6, "Password must be at least 6 characters"),
  name: z.string().trim().min(1).max(80),
  nameMy: z.string().trim().max(80).optional().nullable(),
  role: z.string().trim().min(1).max(50),
  employeeId: z.string().trim().optional().nullable(),
});

function serializeUser(u: {
  id: string;
  email: string;
  name: string;
  nameMy: string | null;
  role: string;
  permissions: string | null;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  employee: {
    id: string;
    employeeNo: string;
    firstName: string;
    lastName: string;
    department: { id: string; name: string; companyId: string | null } | null;
  } | null;
}, roleName: string | undefined) {
  return {
    ...u,
    roleName,
    permissions: parsePermissions(u.permissions),
    hasCustomPermissions: u.permissions !== null && u.permissions.trim().length > 0,
  };
}

// GET /api/users
export async function GET() {
  const { error } = await requireAuth(["SUPER_ADMIN"]);
  if (error) return error;

  await ensureSystemRoles();

  const [users, roles] = await Promise.all([
    db.user.findMany({
      orderBy: [{ role: "asc" }, { name: "asc" }],
      select: {
        id: true,
        email: true,
        name: true,
        nameMy: true,
        role: true,
        permissions: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        employee: {
          select: {
            id: true,
            employeeNo: true,
            firstName: true,
            lastName: true,
            department: { select: { id: true, name: true, companyId: true } },
          },
        },
      },
    }),
    db.role.findMany({ select: { key: true, name: true } }),
  ]);
  const roleNameMap = new Map(roles.map((r) => [r.key, r.name]));

  return NextResponse.json({
    users: users.map((u) => serializeUser(u, roleNameMap.get(u.role))),
  });
}

// POST /api/users
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(["SUPER_ADMIN"]);
  if (error) return error;

  const body = await req.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }
  const { email, password, name, nameMy, role, employeeId } = parsed.data;

  if (!(await isValidRoleKey(role))) {
    return NextResponse.json({ error: "Unknown role" }, { status: 400 });
  }

  const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    return NextResponse.json({ error: "A user with this email already exists" }, { status: 400 });
  }

  if (employeeId) {
    const employee = await db.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, user: { select: { id: true } } },
    });
    if (!employee) {
      return NextResponse.json({ error: "Employee not found" }, { status: 400 });
    }
    if (employee.user) {
      return NextResponse.json(
        { error: "This employee already has a login account" },
        { status: 400 }
      );
    }
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await db.user.create({
      data: {
        email,
        passwordHash,
        name,
        nameMy: nameMy || null,
        role,
        employeeId: employeeId || null,
      },
      select: {
        id: true,
        email: true,
        name: true,
        nameMy: true,
        role: true,
        permissions: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        employee: {
          select: {
            id: true,
            employeeNo: true,
            firstName: true,
            lastName: true,
            department: { select: { id: true, name: true, companyId: true } },
          },
        },
      },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "User",
      entityId: user.id,
      detail: `Created user "${user.name}" (${user.email}) with role ${role}`,
    });

    const roleRow = await db.role.findUnique({ where: { key: role }, select: { name: true } });
    return NextResponse.json({ user: serializeUser(user, roleRow?.name) });
  } catch (e) {
    console.error("POST /api/users failed", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
