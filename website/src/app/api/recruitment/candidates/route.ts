// Recruitment API — candidates: list + create
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import { CANDIDATE_STAGES } from "@/lib/constants";

const VIEW_ROLES = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"];
const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const emptyToNull = (v: unknown) => (v === "" || v == null ? null : v);
const optionalText = (max: number) =>
  z.preprocess(emptyToNull, z.string().trim().max(max).nullable());
const optionalRating = z.preprocess(
  emptyToNull,
  z.coerce
    .number()
    .int("Rating must be a whole number")
    .min(1, "Rating must be between 1 and 5")
    .max(5, "Rating must be between 1 and 5")
    .nullable()
);

const candidateCreateSchema = z.object({
  jobOpeningId: z.string().trim().min(1, "Job opening is required"),
  name: z.string().trim().min(2, "Candidate name must be at least 2 characters").max(150),
  email: z.preprocess(emptyToNull, z.email("A valid email address is required").max(200).nullable()),
  phone: optionalText(50),
  resumeUrl: optionalText(1000),
  coverLetter: optionalText(4000),
  stage: z.enum(CANDIDATE_STAGES).default("NEW"),
  rating: optionalRating,
  note: optionalText(2000),
});

const candidateInclude = {
  jobOpening: { select: { id: true, title: true } },
  _count: { select: { interviews: true } },
} as const;

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

// GET /api/recruitment/candidates?openingId= — view for management roles
export async function GET(req: NextRequest) {
  const { error } = await requireAuth(VIEW_ROLES);
  if (error) return error;

  const openingId = req.nextUrl.searchParams.get("openingId") ?? "";

  const candidates = await db.candidate.findMany({
    where: openingId ? { jobOpeningId: openingId } : undefined,
    orderBy: { createdAt: "desc" },
    include: candidateInclude,
  });

  return NextResponse.json({ candidates });
}

// POST /api/recruitment/candidates — manage roles only
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;

  const body = await req.json().catch(() => null);
  const parsed = candidateCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  // FK sanity check for a clearer error than a raw P2003
  const jobOpening = await db.jobOpening.findUnique({
    where: { id: data.jobOpeningId },
    select: { id: true, title: true },
  });
  if (!jobOpening) {
    return NextResponse.json({ error: "Job opening not found" }, { status: 400 });
  }

  try {
    const candidate = await db.candidate.create({
      data: {
        jobOpeningId: data.jobOpeningId,
        name: data.name,
        email: data.email,
        phone: data.phone,
        resumeUrl: data.resumeUrl,
        coverLetter: data.coverLetter,
        stage: data.stage,
        rating: data.rating,
        note: data.note,
      },
      include: candidateInclude,
    });

    // Pipeline trail: record how the candidate entered the pipeline
    await db.recruitmentActivity.create({
      data: {
        candidateId: candidate.id,
        action: "STAGE_CHANGE",
        detail: `Added as ${candidate.stage}`,
        actorId: session.userId,
      },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "Candidate",
      entityId: candidate.id,
      detail: `Added candidate "${candidate.name}" to job opening "${jobOpening.title}" (stage: ${candidate.stage})`,
    });

    return NextResponse.json({ candidate }, { status: 201 });
  } catch (e) {
    console.error("recruitment candidates api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
