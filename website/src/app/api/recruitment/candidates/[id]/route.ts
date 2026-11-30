// Recruitment API — candidate detail: update + delete
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import { CANDIDATE_STAGES } from "@/lib/constants";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

// PATCH keeps absent keys absent (undefined passes through) so partial updates work.
const emptyToNullKeepUndef = (v: unknown) => (v === "" ? null : v);
const optionalTextU = (max: number) =>
  z.preprocess(emptyToNullKeepUndef, z.string().trim().max(max).nullable().optional());
const optionalRatingU = z.preprocess(
  emptyToNullKeepUndef,
  z.coerce
    .number()
    .int("Rating must be a whole number")
    .min(1, "Rating must be between 1 and 5")
    .max(5, "Rating must be between 1 and 5")
    .nullable()
    .optional()
);

const candidateUpdateSchema = z.object({
  jobOpeningId: z.string().trim().min(1, "Job opening is required").optional(),
  name: z.string().trim().min(2, "Candidate name must be at least 2 characters").max(150).optional(),
  email: z.preprocess(
    emptyToNullKeepUndef,
    z.email("A valid email address is required").max(200).nullable().optional()
  ),
  phone: optionalTextU(50),
  resumeUrl: optionalTextU(1000),
  coverLetter: optionalTextU(4000),
  stage: z.enum(CANDIDATE_STAGES).optional(),
  rating: optionalRatingU,
  note: optionalTextU(2000),
});

const candidateInclude = {
  jobOpening: { select: { id: true, title: true } },
  _count: { select: { interviews: true } },
} as const;

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

// PATCH /api/recruitment/candidates/:id — manage roles only (fields + stage changes)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.candidate.findUnique({
    where: { id },
    select: { id: true, name: true, stage: true, jobOpeningId: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Candidate not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = candidateUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  // FK sanity check when moving the candidate to another opening
  if (data.jobOpeningId && data.jobOpeningId !== existing.jobOpeningId) {
    const jobOpening = await db.jobOpening.findUnique({
      where: { id: data.jobOpeningId },
      select: { id: true },
    });
    if (!jobOpening) {
      return NextResponse.json({ error: "Job opening not found" }, { status: 400 });
    }
  }

  try {
    const candidate = await db.candidate.update({
      where: { id },
      data,
      include: candidateInclude,
    });

    // Stage changes are recorded on the pipeline trail
    if (data.stage && data.stage !== existing.stage) {
      await db.recruitmentActivity.create({
        data: {
          candidateId: id,
          action: "STAGE_CHANGE",
          detail: `Stage changed: ${existing.stage} → ${data.stage}`,
          actorId: session.userId,
        },
      });
    }

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "Candidate",
      entityId: id,
      detail:
        data.stage && data.stage !== existing.stage
          ? `Updated candidate "${candidate.name}" — stage ${existing.stage} → ${data.stage}`
          : `Updated candidate "${candidate.name}"`,
    });

    return NextResponse.json({ candidate });
  } catch (e) {
    console.error("recruitment candidates api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

// DELETE /api/recruitment/candidates/:id — manage roles only; cascades manually (interviews + activities)
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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

  try {
    await db.$transaction([
      db.interview.deleteMany({ where: { candidateId: id } }),
      db.recruitmentActivity.deleteMany({ where: { candidateId: id } }),
      db.candidate.delete({ where: { id } }),
    ]);

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "Candidate",
      entityId: id,
      detail: `Deleted candidate "${candidate.name}" (with interviews and activity trail)`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("recruitment candidates api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
