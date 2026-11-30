// Holidays API — list + create (management roles only)
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import { yangonMidnightFromInput, yangonTodayMidnightUtc } from "@/lib/yangon-time";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const holidayCreateSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  nameMy: z.string().trim().optional().nullable().transform((v) => v || null),
  date: z.string().trim().regex(YMD_REGEX, "Date must use YYYY-MM-DD format"),
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

function prismaErrorResponse(e: unknown): NextResponse {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "P2002") {
    return NextResponse.json({ error: "A holiday already exists for this date" }, { status: 400 });
  }
  console.error("holidays api error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

// GET /api/holidays — all holidays (asc); ?upcoming=1 keeps only today & later (Yangon), or ?from=YYYY-MM-DD&to=YYYY-MM-DD
export async function GET(req: NextRequest) {
  const { error } = await requireAuth();
  if (error) return error;

  const sp = req.nextUrl.searchParams;
  const upcomingOnly = sp.get("upcoming") === "1";
  const fromParam = sp.get("from");
  const toParam = sp.get("to");

  const fromDate = fromParam ? yangonMidnightFromInput(fromParam) : null;
  const toDate = toParam ? yangonMidnightFromInput(toParam) : null;

  const dateFilter: { gte?: Date; lte?: Date } = {};
  if (upcomingOnly) {
    dateFilter.gte = yangonTodayMidnightUtc();
  } else {
    if (fromDate) dateFilter.gte = fromDate;
    if (toDate) dateFilter.lte = new Date(toDate.getTime() + 24 * 3600000 - 1);
  }

  const holidays = await db.holiday.findMany({
    where: Object.keys(dateFilter).length > 0 ? { date: dateFilter } : undefined,
    orderBy: { date: "asc" },
  });

  return NextResponse.json({ holidays });
}

// POST /api/holidays — register a public holiday (one per Yangon date)
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;

  const body = await req.json().catch(() => null);
  const parsed = holidayCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  const date = yangonMidnightFromInput(data.date);
  if (!date) {
    return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  }

  const duplicate = await db.holiday.findUnique({ where: { date }, select: { id: true } });
  if (duplicate) {
    return NextResponse.json({ error: "A holiday already exists for this date" }, { status: 400 });
  }

  try {
    const holiday = await db.holiday.create({
      data: {
        name: data.name,
        nameMy: data.nameMy,
        date,
      },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "Holiday",
      entityId: holiday.id,
      detail: `Created holiday "${holiday.name}" on ${data.date}`,
    });

    return NextResponse.json({ holiday }, { status: 201 });
  } catch (e) {
    return prismaErrorResponse(e);
  }
}
