// Recruitment API — interviews of a candidate: list + schedule
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import { formatDateTime } from "@/lib/constants";

const VIEW_ROLES = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"];
const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const INTERVIEW_MODES = ["ONSITE", "ONLINE", "PHONE"] as const;

const emptyToNull = (v: unknown) => (v === "" || v == null ? null : v);
const optionalText = (max: number) =>
  z.preprocess(emptyToNull, z.string().trim().max(max).nullable());

const interviewCreateSchema = z.object({
  round: z.coerce
    .number()
    .int("Round must be a whole number")
    .min(1, "Round must be at least 1")
    .max(99, "Round must be 99 or less")
    .default(1),
  scheduledAt: z.coerce.date(),
  mode: z.enum(INTERVIEW_MODES).default("ONSITE"),
  interviewer: optionalText(150),
  location: optionalText(200),
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

// GET /api/recruitment/candidates/:id/interviews — view for management roles
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(VIEW_ROLES);
  if (error) return error;
  const { id } = await params;

  const candidate = await db.candidate.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!candidate) {
    return NextResponse.json({ error: "Candidate not found" }, { status: 404 });
  }

  const interviews = await db.interview.findMany({
    where: { candidateId: id },
    orderBy: { scheduledAt: "desc" },
  });

  return NextResponse.json({ interviews });
}

// POST /api/recruitment/candidates/:id/interviews — manage roles only
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const candidate = await db.candidate.findUnique({
    where: { id },
    select: { id: true, name: true },
  });
  if (!candidate) {
    return NextResponse.json({ error: "Candidate not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = interviewCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  try {
    const interview = await db.interview.create({
      data: {
        candidateId: id,
        round: data.round,
        scheduledAt: data.scheduledAt,
        mode: data.mode,
        interviewer: data.interviewer,
        location: data.location,
      },
    });

    // Pipeline trail: the interview was scheduled
    await db.recruitmentActivity.create({
      data: {
        candidateId: id,
        action: "INTERVIEW_SCHEDULED",
        detail: `Round ${interview.round} (${interview.mode}) scheduled for ${formatDateTime(interview.scheduledAt)}`,
        actorId: session.userId,
      },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "Interview",
      entityId: interview.id,
      detail: `Scheduled round ${interview.round} ${interview.mode} interview for candidate "${candidate.name}"`,
    });

    return NextResponse.json({ interview }, { status: 201 });
  } catch (e) {
    console.error("recruitment interviews api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
