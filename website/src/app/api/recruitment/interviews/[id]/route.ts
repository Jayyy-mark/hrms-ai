// Recruitment API — interview detail: record feedback + result
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const INTERVIEW_RESULTS = ["PASSED", "FAILED", "PENDING"] as const;

// PATCH keeps absent keys absent (undefined passes through) so partial updates work.
const emptyToNullKeepUndef = (v: unknown) => (v === "" ? null : v);

const interviewUpdateSchema = z.object({
  feedback: z.preprocess(
    emptyToNullKeepUndef,
    z.string().trim().max(4000).nullable().optional()
  ),
  result: z.preprocess(
    emptyToNullKeepUndef,
    z.enum(INTERVIEW_RESULTS).nullable().optional()
  ),
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

// PATCH /api/recruitment/interviews/:id — manage roles only (feedback / result PASSED|FAILED|PENDING)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.interview.findUnique({
    where: { id },
    select: {
      id: true,
      round: true,
      result: true,
      candidate: { select: { id: true, name: true } },
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = interviewUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  try {
    const interview = await db.interview.update({
      where: { id },
      data,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "Interview",
      entityId: id,
      detail: `Updated round ${interview.round} interview for candidate "${existing.candidate.name}"` +
        (interview.result ? ` — result: ${interview.result}` : " — feedback recorded"),
    });

    return NextResponse.json({ interview });
  } catch (e) {
    console.error("recruitment interviews api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
