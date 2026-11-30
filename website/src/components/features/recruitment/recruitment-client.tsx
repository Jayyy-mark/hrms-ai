"use client";

// Recruitment module client UI — job openings, candidates & interviews
import { useEffect, useMemo, useState, type ComponentType } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useT, T } from "@/lib/i18n";
import { MmText } from "@/components/shared/mm-text";
import { CANDIDATE_STAGES, formatMoney, formatDate, formatDateTime } from "@/lib/constants";
import {
  Ban,
  Briefcase,
  CalendarClock,
  Loader2,
  MessageSquareMore,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

type DeptLite = { id: string; name: string; nameMy: string | null };

type OpeningRow = {
  id: string;
  title: string;
  description: string | null;
  requirements: string | null;
  openings: number;
  salaryMin: number | null;
  salaryMax: number | null;
  status: string;
  closingDate: string | null;
  createdAt: string;
  department: DeptLite | null;
  _count: { candidates: number };
};

type CandidateRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  resumeUrl: string | null;
  coverLetter: string | null;
  stage: string;
  rating: number | null;
  note: string | null;
  createdAt: string;
  jobOpening: { id: string; title: string };
  _count: { interviews: number };
};

type InterviewRow = {
  id: string;
  candidateId: string;
  round: number;
  scheduledAt: string;
  mode: string;
  interviewer: string | null;
  location: string | null;
  feedback: string | null;
  result: string | null;
  createdAt: string;
};

type OpeningForm = {
  title: string;
  departmentId: string;
  description: string;
  requirements: string;
  openings: string;
  salaryMin: string;
  salaryMax: string;
  closingDate: string;
  status: string;
};

type CandidateForm = {
  jobOpeningId: string;
  name: string;
  email: string;
  phone: string;
  resumeUrl: string;
  coverLetter: string;
  stage: string;
  rating: string;
  note: string;
};

type InterviewForm = {
  round: string;
  scheduledAt: string;
  mode: string;
  interviewer: string;
  location: string;
};

type DeleteTarget = { type: "opening" | "candidate"; id: string; name: string };

// ─── Constants ───────────────────────────────────────────────────────

const NONE = "__none__";
const ALL = "__all__";
const INTERVIEW_MODES = ["ONSITE", "ONLINE", "PHONE"] as const;
const INTERVIEW_RESULTS = ["PENDING", "PASSED", "FAILED"] as const;

const EMPTY_OPENING_FORM: OpeningForm = {
  title: "",
  departmentId: NONE,
  description: "",
  requirements: "",
  openings: "1",
  salaryMin: "",
  salaryMax: "",
  closingDate: "",
  status: "OPEN",
};

const EMPTY_CANDIDATE_FORM: CandidateForm = {
  jobOpeningId: NONE,
  name: "",
  email: "",
  phone: "",
  resumeUrl: "",
  coverLetter: "",
  stage: "NEW",
  rating: NONE,
  note: "",
};

const EMPTY_INTERVIEW_FORM: InterviewForm = {
  round: "1",
  scheduledAt: "",
  mode: "ONSITE",
  interviewer: "",
  location: "",
};

async function readError(res: Response): Promise<string | undefined> {
  try {
    const data = (await res.json()) as { error?: string };
    return data.error;
  } catch {
    return undefined;
  }
}

function salaryRangeText(min: number | null, max: number | null): string {
  if (min == null && max == null) return "—";
  if (min != null && max != null) return `${formatMoney(min)} – ${formatMoney(max)}`;
  const value = min ?? max;
  return value == null ? "—" : formatMoney(value);
}

// ─── Small presentational helpers ────────────────────────────────────

function StatCard({
  icon: Icon,
  label,
  value,
  loading,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: number;
  loading: boolean;
}) {
  return (
    <div className="glass-card flex items-center gap-3 rounded-xl p-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
        <Icon className="h-5 w-5 text-primary" aria-hidden />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-muted-foreground sm:text-sm">{label}</p>
        {loading ? (
          <Skeleton className="mt-1 h-6 w-10" />
        ) : (
          <p className="text-xl font-bold leading-tight sm:text-2xl">{value}</p>
        )}
      </div>
    </div>
  );
}

function OpeningStatusBadge({ status }: { status: string }) {
  const { t } = useT();
  const label = t(`status.${status}`);
  if (status === "OPEN") {
    return (
      <Badge>
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-primary-foreground/80" />
        {label}
      </Badge>
    );
  }
  if (status === "ON_HOLD") {
    return (
      <Badge
        variant="outline"
        className="border-amber-600/40 bg-amber-500/10 text-amber-700 dark:border-amber-500/40 dark:text-amber-400"
      >
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        {label}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-muted-foreground">
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50" />
      {label}
    </Badge>
  );
}

function ResultBadge({ result }: { result: string | null }) {
  const { t } = useT();
  if (!result) return <span className="text-sm text-muted-foreground">—</span>;
  const label = t(`status.${result}`);
  if (result === "PASSED") {
    return (
      <Badge variant="success">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
        {label}
      </Badge>
    );
  }
  if (result === "FAILED") return <Badge variant="destructive">{label}</Badge>;
  return (
    <Badge variant="outline" className="text-muted-foreground">
      {label}
    </Badge>
  );
}

function RatingStars({ rating }: { rating: number | null }) {
  if (rating == null) return <span className="text-sm text-muted-foreground">—</span>;
  return (
    <div className="flex items-center gap-0.5" role="img" aria-label={`Rating ${rating} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden
          className={`h-3.5 w-3.5 ${n <= rating ? "fill-amber-400 text-amber-500" : "text-muted-foreground/30"}`}
        />
      ))}
    </div>
  );
}

function TableSkeletonRows({ cols, rows = 5 }: { cols: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <TableRow key={i}>
          <TableCell colSpan={cols}>
            <Skeleton className="h-5 w-full" />
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}

function EmptyState({
  icon: Icon,
  title,
  hint,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  hint: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <Icon className="h-6 w-6 text-muted-foreground" />
      </div>
      <p className="mm-text text-sm font-medium">{title}</p>
      <p className="mm-text max-w-sm text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────

export function RecruitmentClient({ canManage }: { canManage: boolean }) {
  const { toast } = useToast();
  const { t, bi, isMy } = useT();

  const [openings, setOpenings] = useState<OpeningRow[]>([]);
  const [candidates, setCandidates] = useState<CandidateRow[]>([]);
  const [departments, setDepartments] = useState<DeptLite[]>([]);
  const [openingsLoading, setOpeningsLoading] = useState(true);
  const [candidatesLoading, setCandidatesLoading] = useState(true);

  const [openingSearch, setOpeningSearch] = useState("");
  const [candidateSearch, setCandidateSearch] = useState("");
  const [candidateOpeningFilter, setCandidateOpeningFilter] = useState<string>(ALL);

  // Opening dialog
  const [openingDialogOpen, setOpeningDialogOpen] = useState(false);
  const [editingOpening, setEditingOpening] = useState<OpeningRow | null>(null);
  const [openingForm, setOpeningForm] = useState<OpeningForm>(EMPTY_OPENING_FORM);
  const [openingSaving, setOpeningSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Candidate dialog
  const [candidateDialogOpen, setCandidateDialogOpen] = useState(false);
  const [editingCandidate, setEditingCandidate] = useState<CandidateRow | null>(null);
  const [candidateForm, setCandidateForm] = useState<CandidateForm>(EMPTY_CANDIDATE_FORM);
  const [candidateSaving, setCandidateSaving] = useState(false);
  const [stageUpdatingId, setStageUpdatingId] = useState<string | null>(null);

  // Interviews dialog
  const [interviewsDialogOpen, setInterviewsDialogOpen] = useState(false);
  const [interviewsFor, setInterviewsFor] = useState<CandidateRow | null>(null);
  const [interviews, setInterviews] = useState<InterviewRow[]>([]);
  const [interviewsLoading, setInterviewsLoading] = useState(false);
  const [interviewForm, setInterviewForm] = useState<InterviewForm>(EMPTY_INTERVIEW_FORM);
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [resultDrafts, setResultDrafts] = useState<Record<string, string>>({});
  const [resultSavingId, setResultSavingId] = useState<string | null>(null);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  // ── Data loading ──
  function reloadOpenings() {
    fetch("/api/recruitment/openings")
      .then((r) => r.json())
      .then((data: { openings?: OpeningRow[] }) => {
        if (Array.isArray(data.openings)) setOpenings(data.openings);
      })
      .catch(() => {});
  }

  function reloadCandidates() {
    fetch("/api/recruitment/candidates")
      .then((r) => r.json())
      .then((data: { candidates?: CandidateRow[] }) => {
        if (Array.isArray(data.candidates)) setCandidates(data.candidates);
      })
      .catch(() => {});
  }

  // Initial load — setState only inside fetch callbacks (never synchronously)
  useEffect(() => {
    fetch("/api/recruitment/openings")
      .then((r) => r.json())
      .then((data: { openings?: OpeningRow[] }) => {
        if (Array.isArray(data.openings)) setOpenings(data.openings);
      })
      .catch(() => {
        toast({ title: t("common.error"), variant: "destructive" });
      })
      .finally(() => setOpeningsLoading(false));

    fetch("/api/recruitment/candidates")
      .then((r) => r.json())
      .then((data: { candidates?: CandidateRow[] }) => {
        if (Array.isArray(data.candidates)) setCandidates(data.candidates);
      })
      .catch(() => {
        toast({ title: t("common.error"), variant: "destructive" });
      })
      .finally(() => setCandidatesLoading(false));

    fetch("/api/departments")
      .then((r) => r.json())
      .then((data: { departments?: DeptLite[] }) => {
        if (Array.isArray(data.departments)) setDepartments(data.departments);
      })
      .catch(() => {});
  }, []);

  // ── Client-side filtering ──
  const filteredOpenings = useMemo(() => {
    const q = openingSearch.trim().toLowerCase();
    if (!q) return openings;
    return openings.filter((o) =>
      `${o.title} ${o.department?.name ?? ""} ${o.department?.nameMy ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [openings, openingSearch]);

  const filteredCandidates = useMemo(() => {
    const q = candidateSearch.trim().toLowerCase();
    return candidates.filter((c) => {
      if (candidateOpeningFilter !== ALL && c.jobOpening.id !== candidateOpeningFilter) return false;
      if (!q) return true;
      return `${c.name} ${c.email ?? ""} ${c.phone ?? ""} ${c.jobOpening.title}`
        .toLowerCase()
        .includes(q);
    });
  }, [candidates, candidateSearch, candidateOpeningFilter]);

  // ── Stats ──
  const openJobs = useMemo(() => openings.filter((o) => o.status === "OPEN").length, [openings]);
  const interviewing = useMemo(
    () => candidates.filter((c) => c.stage === "INTERVIEW").length,
    [candidates]
  );
  const hired = useMemo(() => candidates.filter((c) => c.stage === "HIRED").length, [candidates]);

  // ── Opening dialog ──
  function openOpeningDialog(opening?: OpeningRow) {
    setEditingOpening(opening ?? null);
    setOpeningForm(
      opening
        ? {
            title: opening.title,
            departmentId: opening.department?.id ?? NONE,
            description: opening.description ?? "",
            requirements: opening.requirements ?? "",
            openings: String(opening.openings),
            salaryMin: opening.salaryMin == null ? "" : String(opening.salaryMin),
            salaryMax: opening.salaryMax == null ? "" : String(opening.salaryMax),
            closingDate: opening.closingDate ? opening.closingDate.slice(0, 10) : "",
            status: opening.status,
          }
        : { ...EMPTY_OPENING_FORM }
    );
    setOpeningDialogOpen(true);
  }

  async function saveOpening() {
    const title = openingForm.title.trim();
    if (title.length < 2) {
      toast({ title: t("common.error"), description: t("recruitment.jobTitle"), variant: "destructive" });
      return;
    }
    const openingsNum = Number(openingForm.openings);
    if (!Number.isInteger(openingsNum) || openingsNum < 1) {
      toast({ title: t("common.error"), description: t("recruitment.headcount"), variant: "destructive" });
      return;
    }
    const minRaw = openingForm.salaryMin.trim();
    const maxRaw = openingForm.salaryMax.trim();
    const salaryMin = minRaw === "" ? null : Number(minRaw);
    const salaryMax = maxRaw === "" ? null : Number(maxRaw);
    if (
      (salaryMin != null && (!Number.isFinite(salaryMin) || salaryMin < 0)) ||
      (salaryMax != null && (!Number.isFinite(salaryMax) || salaryMax < 0))
    ) {
      toast({ title: t("common.error"), description: t("recruitment.salaryRange"), variant: "destructive" });
      return;
    }
    if (salaryMin != null && salaryMax != null && salaryMin > salaryMax) {
      toast({ title: t("common.error"), description: t("recruitment.salaryRange"), variant: "destructive" });
      return;
    }

    setOpeningSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title,
        departmentId: openingForm.departmentId === NONE ? null : openingForm.departmentId,
        description: openingForm.description.trim() || null,
        requirements: openingForm.requirements.trim() || null,
        openings: openingsNum,
        salaryMin,
        salaryMax,
        closingDate: openingForm.closingDate || null,
      };
      if (editingOpening) payload.status = openingForm.status;

      const res = await fetch(
        editingOpening ? `/api/recruitment/openings/${editingOpening.id}` : "/api/recruitment/openings",
        {
          method: editingOpening ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      if (!res.ok) {
        const errMsg = await readError(res);
        toast({ title: t("common.error"), description: errMsg, variant: "destructive" });
        return;
      }
      toast({ title: editingOpening ? t("common.updated") : t("common.created"), description: title });
      setOpeningDialogOpen(false);
      reloadOpenings();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setOpeningSaving(false);
    }
  }

  // ── Close / reopen an opening (status only) ──
  async function toggleOpeningStatus(opening: OpeningRow) {
    const nextStatus = opening.status === "CLOSED" ? "OPEN" : "CLOSED";
    setTogglingId(opening.id);
    try {
      const res = await fetch(`/api/recruitment/openings/${opening.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const errMsg = await readError(res);
        toast({ title: t("common.error"), description: errMsg, variant: "destructive" });
        return;
      }
      toast({
        title: t("common.updated"),
        description: `${opening.title} — ${t(`status.${nextStatus}`)}`,
      });
      reloadOpenings();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setTogglingId(null);
    }
  }

  // ── Candidate dialog ──
  function openCandidateDialog(candidate?: CandidateRow) {
    setEditingCandidate(candidate ?? null);
    setCandidateForm(
      candidate
        ? {
            jobOpeningId: candidate.jobOpening.id,
            name: candidate.name,
            email: candidate.email ?? "",
            phone: candidate.phone ?? "",
            resumeUrl: candidate.resumeUrl ?? "",
            coverLetter: candidate.coverLetter ?? "",
            stage: candidate.stage,
            rating: candidate.rating == null ? NONE : String(candidate.rating),
            note: candidate.note ?? "",
          }
        : { ...EMPTY_CANDIDATE_FORM }
    );
    setCandidateDialogOpen(true);
  }

  async function saveCandidate() {
    const name = candidateForm.name.trim();
    if (name.length < 2) {
      toast({ title: t("common.error"), description: t("recruitment.candidateName"), variant: "destructive" });
      return;
    }
    if (candidateForm.jobOpeningId === NONE || !candidateForm.jobOpeningId) {
      toast({ title: t("common.error"), description: t("recruitment.selectOpening"), variant: "destructive" });
      return;
    }
    const rating =
      candidateForm.rating === NONE || candidateForm.rating === "" ? null : Number(candidateForm.rating);
    if (rating != null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
      toast({ title: t("common.error"), description: t("recruitment.rating"), variant: "destructive" });
      return;
    }

    setCandidateSaving(true);
    try {
      const payload = {
        jobOpeningId: candidateForm.jobOpeningId,
        name,
        email: candidateForm.email.trim() || null,
        phone: candidateForm.phone.trim() || null,
        resumeUrl: candidateForm.resumeUrl.trim() || null,
        coverLetter: candidateForm.coverLetter.trim() || null,
        stage: candidateForm.stage,
        rating,
        note: candidateForm.note.trim() || null,
      };
      const res = await fetch(
        editingCandidate
          ? `/api/recruitment/candidates/${editingCandidate.id}`
          : "/api/recruitment/candidates",
        {
          method: editingCandidate ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      if (!res.ok) {
        const errMsg = await readError(res);
        toast({ title: t("common.error"), description: errMsg, variant: "destructive" });
        return;
      }
      toast({ title: editingCandidate ? t("common.updated") : t("common.created"), description: name });
      setCandidateDialogOpen(false);
      reloadCandidates();
      reloadOpenings(); // candidate counts on openings may change
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setCandidateSaving(false);
    }
  }

  // ── Inline stage change ──
  async function changeStage(candidate: CandidateRow, stage: string) {
    if (stage === candidate.stage) return;
    setStageUpdatingId(candidate.id);
    try {
      const res = await fetch(`/api/recruitment/candidates/${candidate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage }),
      });
      if (!res.ok) {
        const errMsg = await readError(res);
        toast({ title: t("common.error"), description: errMsg, variant: "destructive" });
        return;
      }
      toast({
        title: t("common.updated"),
        description: `${candidate.name} → ${t(`status.${stage}`)}`,
      });
      reloadCandidates();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setStageUpdatingId(null);
    }
  }

  // ── Interviews dialog ──
  function loadInterviews(candidateId: string) {
    setInterviewsLoading(true);
    fetch(`/api/recruitment/candidates/${candidateId}/interviews`)
      .then((r) => r.json())
      .then((data: { interviews?: InterviewRow[] }) => {
        const list = Array.isArray(data.interviews) ? data.interviews : [];
        setInterviews(list);
        const fDrafts: Record<string, string> = {};
        const rDrafts: Record<string, string> = {};
        let maxRound = 0;
        for (const iv of list) {
          fDrafts[iv.id] = iv.feedback ?? "";
          rDrafts[iv.id] = iv.result ?? NONE;
          if (iv.round > maxRound) maxRound = iv.round;
        }
        setFeedbackDrafts(fDrafts);
        setResultDrafts(rDrafts);
        setInterviewForm((f) => ({ ...f, round: String(maxRound + 1) }));
      })
      .catch(() => {
        toast({ title: t("common.error"), variant: "destructive" });
      })
      .finally(() => setInterviewsLoading(false));
  }

  function openInterviewsDialog(candidate: CandidateRow) {
    setInterviewsFor(candidate);
    setInterviews([]);
    setFeedbackDrafts({});
    setResultDrafts({});
    setInterviewsDialogOpen(true);
    loadInterviews(candidate.id);
  }

  async function scheduleInterview() {
    if (!interviewsFor) return;
    const round = Number(interviewForm.round);
    if (!Number.isInteger(round) || round < 1) {
      toast({ title: t("common.error"), description: t("recruitment.round"), variant: "destructive" });
      return;
    }
    if (!interviewForm.scheduledAt) {
      toast({ title: t("common.error"), description: t("recruitment.scheduledAt"), variant: "destructive" });
      return;
    }

    setScheduleSaving(true);
    try {
      const res = await fetch(`/api/recruitment/candidates/${interviewsFor.id}/interviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          round,
          scheduledAt: interviewForm.scheduledAt,
          mode: interviewForm.mode,
          interviewer: interviewForm.interviewer.trim() || null,
          location: interviewForm.location.trim() || null,
        }),
      });
      if (!res.ok) {
        const errMsg = await readError(res);
        toast({ title: t("common.error"), description: errMsg, variant: "destructive" });
        return;
      }
      toast({
        title: t("common.created"),
        description: `${interviewsFor.name} · ${t("recruitment.round")} ${round}`,
      });
      setInterviewForm((f) => ({ ...f, scheduledAt: "", round: String(round + 1) }));
      loadInterviews(interviewsFor.id);
      reloadCandidates(); // interview counts may change
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setScheduleSaving(false);
    }
  }

  async function saveInterviewResult(interview: InterviewRow) {
    setResultSavingId(interview.id);
    try {
      const res = await fetch(`/api/recruitment/interviews/${interview.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          feedback: feedbackDrafts[interview.id] ?? "",
          result: resultDrafts[interview.id] === NONE ? null : resultDrafts[interview.id] ?? null,
        }),
      });
      if (!res.ok) {
        const errMsg = await readError(res);
        toast({ title: t("common.error"), description: errMsg, variant: "destructive" });
        return;
      }
      toast({ title: t("common.updated"), description: `${t("recruitment.round")} ${interview.round}` });
      if (interviewsFor) loadInterviews(interviewsFor.id);
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setResultSavingId(null);
    }
  }

  // ── Delete ──
  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const url =
        deleteTarget.type === "opening"
          ? `/api/recruitment/openings/${deleteTarget.id}`
          : `/api/recruitment/candidates/${deleteTarget.id}`;
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) {
        const errMsg = await readError(res);
        toast({ title: t("common.error"), description: errMsg, variant: "destructive" });
        return;
      }
      toast({ title: t("common.deleted"), description: deleteTarget.name });
      setDeleteTarget(null);
      reloadOpenings();
      reloadCandidates();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  }

  const actionBtn =
    "h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:text-foreground";

  const deptLabel = (d: DeptLite | null) =>
    d ? <MmText>{bi(d.name, d.nameMy)}</MmText> : <span className="text-muted-foreground">—</span>;

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-6">
      {/* ── Header ── */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">
            <T k="recruitment.title" />
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <T k="recruitment.subtitle" />
          </p>
        </div>
      </header>

      {/* ── Stats ── */}
      <section aria-label={t("recruitment.pipeline")} className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard
          icon={Briefcase}
          label={t("recruitment.statOpenJobs")}
          value={openJobs}
          loading={openingsLoading}
        />
        <StatCard
          icon={Users}
          label={t("recruitment.statCandidates")}
          value={candidates.length}
          loading={candidatesLoading}
        />
        <StatCard
          icon={CalendarClock}
          label={t("recruitment.statInterviewing")}
          value={interviewing}
          loading={candidatesLoading}
        />
        <StatCard
          icon={UserCheck}
          label={t("recruitment.statHired")}
          value={hired}
          loading={candidatesLoading}
        />
      </section>

      <Tabs defaultValue="openings" className="space-y-4">
        <TabsList className="h-auto w-full flex-wrap justify-start gap-1 sm:w-auto">
          <TabsTrigger value="openings" className="gap-1.5">
            <Briefcase className="h-4 w-4" aria-hidden />
            <T k="recruitment.tabOpenings" />
            <Badge variant="secondary" className="ml-1">
              {openings.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="candidates" className="gap-1.5">
            <Users className="h-4 w-4" aria-hidden />
            <T k="recruitment.tabCandidates" />
            <Badge variant="secondary" className="ml-1">
              {candidates.length}
            </Badge>
          </TabsTrigger>
        </TabsList>

        {/* ── Openings tab ── */}
        <TabsContent value="openings">
          <Card className="glass-card gap-4 border-0 p-4 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative w-full sm:max-w-xs">
                <Search
                  className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  value={openingSearch}
                  onChange={(e) => setOpeningSearch(e.target.value)}
                  placeholder={t("recruitment.searchOpenings")}
                  aria-label={t("recruitment.searchOpenings")}
                  className="pl-8"
                />
              </div>
              {canManage && (
                <Button onClick={() => openOpeningDialog()} className="sm:ml-auto">
                  <Plus className="mr-2 h-4 w-4" aria-hidden />
                  <T k="recruitment.newOpening" />
                </Button>
              )}
            </div>

            <div className="max-h-[36rem] overflow-auto">
              <Table className="min-w-[920px]">
                <TableHeader className="sticky top-0 z-10 bg-card">
                  <TableRow>
                    <TableHead>
                      <T k="recruitment.jobTitle" />
                    </TableHead>
                    <TableHead>
                      <T k="common.department" />
                    </TableHead>
                    <TableHead className="text-center">
                      <T k="recruitment.headcount" />
                    </TableHead>
                    <TableHead>
                      <T k="recruitment.salaryRange" />
                    </TableHead>
                    <TableHead>
                      <T k="recruitment.closingDate" />
                    </TableHead>
                    <TableHead>
                      <T k="common.status" />
                    </TableHead>
                    <TableHead className="text-center">
                      <T k="recruitment.statCandidates" />
                    </TableHead>
                    {canManage && (
                      <TableHead className="text-right">
                        <T k="common.actions" />
                      </TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {openingsLoading ? (
                    <TableSkeletonRows cols={canManage ? 8 : 7} />
                  ) : filteredOpenings.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={canManage ? 8 : 7}>
                        <EmptyState
                          icon={Briefcase}
                          title={t("recruitment.noOpenings")}
                          hint={t("recruitment.noOpeningsHint")}
                        />
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredOpenings.map((o) => (
                      <TableRow key={o.id}>
                        <TableCell>
                          <div className="font-medium">{o.title}</div>
                          {o.description && (
                            <div className="mt-0.5 max-w-[16rem] truncate text-xs text-muted-foreground">
                              {o.description}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>{deptLabel(o.department)}</TableCell>
                        <TableCell className="text-center text-sm">{o.openings}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          {salaryRangeText(o.salaryMin, o.salaryMax)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                          {o.closingDate ? formatDate(o.closingDate) : "—"}
                        </TableCell>
                        <TableCell>
                          <OpeningStatusBadge status={o.status} />
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant="secondary" className="gap-1">
                            <Users className="h-3 w-3" aria-hidden />
                            {o._count.candidates}
                          </Badge>
                        </TableCell>
                        {canManage && (
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                className={actionBtn}
                                aria-label={`${t("common.edit")}: ${o.title}`}
                                title={t("common.edit")}
                                onClick={() => openOpeningDialog(o)}
                              >
                                <Pencil className="h-4 w-4" aria-hidden />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className={actionBtn}
                                aria-label={
                                  o.status === "CLOSED"
                                    ? `${t("recruitment.reopenOpening")}: ${o.title}`
                                    : `${t("recruitment.closeOpening")}: ${o.title}`
                                }
                                title={o.status === "CLOSED" ? t("recruitment.reopenOpening") : t("recruitment.closeOpening")}
                                disabled={togglingId === o.id}
                                onClick={() => toggleOpeningStatus(o)}
                              >
                                {togglingId === o.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                                ) : o.status === "CLOSED" ? (
                                  <RotateCcw className="h-4 w-4" aria-hidden />
                                ) : (
                                  <Ban className="h-4 w-4" aria-hidden />
                                )}
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className={actionBtn}
                                aria-label={`${t("common.delete")}: ${o.title}`}
                                title={t("common.delete")}
                                onClick={() =>
                                  setDeleteTarget({ type: "opening", id: o.id, name: o.title })
                                }
                              >
                                <Trash2 className="h-4 w-4" aria-hidden />
                              </Button>
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </TabsContent>

        {/* ── Candidates tab ── */}
        <TabsContent value="candidates">
          <Card className="glass-card gap-4 border-0 p-4 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="w-full sm:max-w-[13rem]">
                <Select value={candidateOpeningFilter} onValueChange={setCandidateOpeningFilter}>
                  <SelectTrigger
                    className="w-full"
                    aria-label={t("recruitment.allOpenings")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>
                      <T k="recruitment.allOpenings" />
                    </SelectItem>
                    {openings.map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="relative w-full sm:max-w-xs">
                <Search
                  className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  value={candidateSearch}
                  onChange={(e) => setCandidateSearch(e.target.value)}
                  placeholder={t("recruitment.searchCandidates")}
                  aria-label={t("recruitment.searchCandidates")}
                  className="pl-8"
                />
              </div>
              {canManage && (
                <Button
                  onClick={() => openCandidateDialog()}
                  className="sm:ml-auto"
                  disabled={openings.length === 0}
                >
                  <Plus className="mr-2 h-4 w-4" aria-hidden />
                  <T k="recruitment.newCandidate" />
                </Button>
              )}
            </div>

            <div className="max-h-[36rem] overflow-auto">
              <Table className="min-w-[980px]">
                <TableHeader className="sticky top-0 z-10 bg-card">
                  <TableRow>
                    <TableHead>
                      <T k="recruitment.candidateName" />
                    </TableHead>
                    <TableHead>
                      <T k="recruitment.applyingFor" />
                    </TableHead>
                    <TableHead>
                      <T k="recruitment.contact" />
                    </TableHead>
                    <TableHead>
                      <T k="recruitment.stage" />
                    </TableHead>
                    <TableHead>
                      <T k="recruitment.rating" />
                    </TableHead>
                    <TableHead>
                      <T k="recruitment.appliedOn" />
                    </TableHead>
                    {canManage && (
                      <TableHead className="text-right">
                        <T k="common.actions" />
                      </TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {candidatesLoading ? (
                    <TableSkeletonRows cols={canManage ? 7 : 6} />
                  ) : filteredCandidates.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={canManage ? 7 : 6}>
                        <EmptyState
                          icon={Users}
                          title={t("recruitment.noCandidates")}
                          hint={t("recruitment.noCandidatesHint")}
                        />
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredCandidates.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell>
                          <div className="font-medium">{c.name}</div>
                          {c.note && (
                            <div className="mt-0.5 max-w-[14rem] truncate text-xs text-muted-foreground">
                              {c.note}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="text-sm">{c.jobOpening.title}</div>
                        </TableCell>
                        <TableCell>
                          {c.email || c.phone ? (
                            <div className="space-y-0.5 text-sm">
                              {c.email && <div className="max-w-[12rem] truncate">{c.email}</div>}
                              {c.phone && <div className="text-muted-foreground">{c.phone}</div>}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {canManage ? (
                            <Select
                              value={c.stage}
                              disabled={stageUpdatingId === c.id}
                              onValueChange={(v) => changeStage(c, v)}
                            >
                              <SelectTrigger
                                size="sm"
                                className="h-8 w-[128px] text-xs"
                                aria-label={`${t("recruitment.changeStage")}: ${c.name}`}
                                title={t("recruitment.changeStage")}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {CANDIDATE_STAGES.map((s) => (
                                  <SelectItem key={s} value={s}>
                                    {t(`status.${s}`)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Badge variant="secondary">{t(`status.${c.stage}`)}</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <RatingStars rating={c.rating} />
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                          {formatDate(c.createdAt)}
                        </TableCell>
                        {canManage && (
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 gap-1.5"
                                aria-label={`${t("recruitment.interviews")}: ${c.name}`}
                                title={t("recruitment.interviews")}
                                onClick={() => openInterviewsDialog(c)}
                              >
                                <MessageSquareMore className="h-3.5 w-3.5" aria-hidden />
                                {c._count.interviews}
                                <span className="sr-only">
                                  <T k="recruitment.interviews" />
                                </span>
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className={actionBtn}
                                aria-label={`${t("common.edit")}: ${c.name}`}
                                title={t("common.edit")}
                                onClick={() => openCandidateDialog(c)}
                              >
                                <Pencil className="h-4 w-4" aria-hidden />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className={actionBtn}
                                aria-label={`${t("common.delete")}: ${c.name}`}
                                title={t("common.delete")}
                                onClick={() =>
                                  setDeleteTarget({ type: "candidate", id: c.id, name: c.name })
                                }
                              >
                                <Trash2 className="h-4 w-4" aria-hidden />
                              </Button>
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ── Opening create/edit dialog ── */}
      <Dialog open={openingDialogOpen} onOpenChange={setOpeningDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingOpening ? t("recruitment.editOpening") : t("recruitment.newOpening")}
            </DialogTitle>
            <DialogDescription>
              {editingOpening ? t("recruitment.editOpeningDesc") : t("recruitment.newOpeningDesc")}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="op-title">
                <T k="recruitment.jobTitle" /> *
              </Label>
              <Input
                id="op-title"
                value={openingForm.title}
                onChange={(e) => setOpeningForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Senior Accountant"
                autoFocus
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="op-dept">
                  <T k="common.department" />
                </Label>
                <Select
                  value={openingForm.departmentId}
                  onValueChange={(v) => setOpeningForm((f) => ({ ...f, departmentId: v }))}
                >
                  <SelectTrigger id="op-dept" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>
                      <T k="common.none" />
                    </SelectItem>
                    {departments.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        <MmText>{bi(d.name, d.nameMy)}</MmText>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="op-count">
                  <T k="recruitment.headcount" /> *
                </Label>
                <Input
                  id="op-count"
                  type="number"
                  min={1}
                  value={openingForm.openings}
                  onChange={(e) => setOpeningForm((f) => ({ ...f, openings: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="op-smin">
                  <T k="recruitment.salaryMin" />
                </Label>
                <Input
                  id="op-smin"
                  type="number"
                  min={0}
                  placeholder="Ks"
                  value={openingForm.salaryMin}
                  onChange={(e) => setOpeningForm((f) => ({ ...f, salaryMin: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="op-smax">
                  <T k="recruitment.salaryMax" />
                </Label>
                <Input
                  id="op-smax"
                  type="number"
                  min={0}
                  placeholder="Ks"
                  value={openingForm.salaryMax}
                  onChange={(e) => setOpeningForm((f) => ({ ...f, salaryMax: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="op-close">
                  <T k="recruitment.closingDate" />
                </Label>
                <Input
                  id="op-close"
                  type="date"
                  value={openingForm.closingDate}
                  onChange={(e) => setOpeningForm((f) => ({ ...f, closingDate: e.target.value }))}
                />
              </div>
            </div>

            {editingOpening && (
              <div className="space-y-1.5">
                <Label>
                  <T k="common.status" />
                </Label>
                <Select
                  value={openingForm.status}
                  onValueChange={(v) => setOpeningForm((f) => ({ ...f, status: v }))}
                >
                  <SelectTrigger className="w-full sm:w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(["OPEN", "ON_HOLD", "CLOSED"] as const).map((s) => (
                      <SelectItem key={s} value={s}>
                        {t(`status.${s}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="op-desc">
                <T k="common.description" />
              </Label>
              <Textarea
                id="op-desc"
                rows={3}
                value={openingForm.description}
                onChange={(e) => setOpeningForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="op-req">
                <T k="recruitment.requirements" />
              </Label>
              <Textarea
                id="op-req"
                rows={3}
                value={openingForm.requirements}
                onChange={(e) => setOpeningForm((f) => ({ ...f, requirements: e.target.value }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpeningDialogOpen(false)}>
              <T k="common.cancel" />
            </Button>
            <Button onClick={saveOpening} disabled={openingSaving}>
              {openingSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {editingOpening ? t("common.saveChanges") : t("common.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Candidate create/edit dialog ── */}
      <Dialog open={candidateDialogOpen} onOpenChange={setCandidateDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingCandidate ? t("recruitment.editCandidate") : t("recruitment.newCandidate")}
            </DialogTitle>
            <DialogDescription>
              {editingCandidate
                ? t("recruitment.editCandidateDesc")
                : t("recruitment.newCandidateDesc")}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="cd-opening">
                <T k="recruitment.applyingFor" /> *
              </Label>
              <Select
                value={candidateForm.jobOpeningId}
                onValueChange={(v) => setCandidateForm((f) => ({ ...f, jobOpeningId: v }))}
              >
                <SelectTrigger id="cd-opening" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE} disabled>
                    <T k="recruitment.selectOpening" />
                  </SelectItem>
                  {openings.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cd-name">
                  <T k="recruitment.candidateName" /> *
                </Label>
                <Input
                  id="cd-name"
                  value={candidateForm.name}
                  onChange={(e) => setCandidateForm((f) => ({ ...f, name: e.target.value }))}
                  autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cd-stage">
                  <T k="recruitment.stage" />
                </Label>
                <Select
                  value={candidateForm.stage}
                  onValueChange={(v) => setCandidateForm((f) => ({ ...f, stage: v }))}
                >
                  <SelectTrigger id="cd-stage" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CANDIDATE_STAGES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {t(`status.${s}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cd-email">
                  <T k="common.email" />
                </Label>
                <Input
                  id="cd-email"
                  type="email"
                  value={candidateForm.email}
                  onChange={(e) => setCandidateForm((f) => ({ ...f, email: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cd-phone">
                  <T k="common.phone" />
                </Label>
                <Input
                  id="cd-phone"
                  type="tel"
                  value={candidateForm.phone}
                  onChange={(e) => setCandidateForm((f) => ({ ...f, phone: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cd-resume">
                  <T k="recruitment.resumeUrl" />
                </Label>
                <Input
                  id="cd-resume"
                  type="url"
                  placeholder="https://…"
                  value={candidateForm.resumeUrl}
                  onChange={(e) => setCandidateForm((f) => ({ ...f, resumeUrl: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cd-rating">
                  <T k="recruitment.rating" />
                </Label>
                <Select
                  value={candidateForm.rating}
                  onValueChange={(v) => setCandidateForm((f) => ({ ...f, rating: v }))}
                >
                  <SelectTrigger id="cd-rating" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>
                      <T k="recruitment.noRating" />
                    </SelectItem>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {"★".repeat(n)} ({n}/5)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cd-cover">
                <T k="recruitment.coverLetter" />
              </Label>
              <Textarea
                id="cd-cover"
                rows={3}
                value={candidateForm.coverLetter}
                onChange={(e) => setCandidateForm((f) => ({ ...f, coverLetter: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cd-note">
                <T k="common.notes" />
              </Label>
              <Textarea
                id="cd-note"
                rows={2}
                value={candidateForm.note}
                onChange={(e) => setCandidateForm((f) => ({ ...f, note: e.target.value }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCandidateDialogOpen(false)}>
              <T k="common.cancel" />
            </Button>
            <Button onClick={saveCandidate} disabled={candidateSaving}>
              {candidateSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {editingCandidate ? t("common.saveChanges") : t("common.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Interviews dialog (per candidate) ── */}
      <Dialog open={interviewsDialogOpen} onOpenChange={setInterviewsDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              <T k="recruitment.interviews" />
            </DialogTitle>
            <DialogDescription>
              {interviewsFor ? `${interviewsFor.name} · ${interviewsFor.jobOpening.title}` : ""}
              {" — "}
              <T k="recruitment.interviewsHint" />
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[38vh] space-y-3 overflow-y-auto pr-1">
            {interviewsLoading ? (
              <div className="space-y-2">
                {[0, 1].map((i) => (
                  <Skeleton key={i} className="h-24 w-full" />
                ))}
              </div>
            ) : interviews.length === 0 ? (
              <EmptyState
                icon={CalendarClock}
                title={t("recruitment.noInterviews")}
                hint={t("recruitment.noInterviewsHint")}
              />
            ) : (
              interviews.map((iv) => (
                <div key={iv.id} className="space-y-2 rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">
                      <T k="recruitment.round" /> {iv.round}
                    </Badge>
                    <Badge variant="outline">{t(`status.${iv.mode}`)}</Badge>
                    <ResultBadge result={iv.result} />
                    <span className="ml-auto text-xs text-muted-foreground">
                      {formatDateTime(iv.scheduledAt)}
                    </span>
                  </div>
                  {(iv.interviewer || iv.location) && (
                    <div className="text-xs text-muted-foreground">
                      {iv.interviewer && (
                        <span>
                          {t("recruitment.interviewer")}: {iv.interviewer}
                        </span>
                      )}
                      {iv.interviewer && iv.location && <span className="mx-2">·</span>}
                      {iv.location && (
                        <span>
                          {t("recruitment.location")}: {iv.location}
                        </span>
                      )}
                    </div>
                  )}

                  {canManage ? (
                    <div className="grid gap-2 pt-1 sm:grid-cols-[1fr_auto] sm:items-end">
                      <div className="space-y-1">
                        <Label htmlFor={`fb-${iv.id}`} className="text-xs">
                          <T k="recruitment.feedback" />
                        </Label>
                        <Textarea
                          id={`fb-${iv.id}`}
                          rows={2}
                          value={feedbackDrafts[iv.id] ?? ""}
                          onChange={(e) =>
                            setFeedbackDrafts((d) => ({ ...d, [iv.id]: e.target.value }))
                          }
                        />
                      </div>
                      <div className="flex items-end gap-2">
                        <div className="space-y-1">
                          <Label className="text-xs">
                            <T k="recruitment.result" />
                          </Label>
                          <Select
                            value={resultDrafts[iv.id] ?? NONE}
                            onValueChange={(v) => setResultDrafts((d) => ({ ...d, [iv.id]: v }))}
                          >
                            <SelectTrigger size="sm" className="w-[110px]" aria-label={t("recruitment.result")}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE}>
                                <T k="common.none" />
                              </SelectItem>
                              {INTERVIEW_RESULTS.map((r) => (
                                <SelectItem key={r} value={r}>
                                  {t(`status.${r}`)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <Button
                          size="sm"
                          className="h-9"
                          disabled={resultSavingId === iv.id}
                          onClick={() => saveInterviewResult(iv)}
                        >
                          {resultSavingId === iv.id ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                          ) : null}
                          <T k="recruitment.saveResult" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm">
                      {iv.feedback || <span className="text-muted-foreground">{t("recruitment.noFeedbackYet")}</span>}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>

          {canManage && (
            <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
              <p className="text-sm font-medium">
                <T k="recruitment.scheduleInterview" />
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="iv-round">
                    <T k="recruitment.round" /> *
                  </Label>
                  <Input
                    id="iv-round"
                    type="number"
                    min={1}
                    value={interviewForm.round}
                    onChange={(e) => setInterviewForm((f) => ({ ...f, round: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="iv-at">
                    <T k="recruitment.scheduledAt" /> *
                  </Label>
                  <Input
                    id="iv-at"
                    type="datetime-local"
                    value={interviewForm.scheduledAt}
                    onChange={(e) => setInterviewForm((f) => ({ ...f, scheduledAt: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>
                    <T k="recruitment.mode" />
                  </Label>
                  <Select
                    value={interviewForm.mode}
                    onValueChange={(v) => setInterviewForm((f) => ({ ...f, mode: v }))}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {INTERVIEW_MODES.map((m) => (
                        <SelectItem key={m} value={m}>
                          {t(`status.${m}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="iv-int">
                    <T k="recruitment.interviewer" />
                  </Label>
                  <Input
                    id="iv-int"
                    value={interviewForm.interviewer}
                    onChange={(e) => setInterviewForm((f) => ({ ...f, interviewer: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="iv-loc">
                    <T k="recruitment.location" />
                  </Label>
                  <Input
                    id="iv-loc"
                    value={interviewForm.location}
                    onChange={(e) => setInterviewForm((f) => ({ ...f, location: e.target.value }))}
                  />
                </div>
              </div>
              <Button onClick={scheduleInterview} disabled={scheduleSaving} className="w-full sm:w-auto">
                {scheduleSaving ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Plus className="mr-2 h-4 w-4" aria-hidden />
                )}
                <T k="recruitment.scheduleInterview" />
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Delete confirmation ── */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <T k="common.deleteConfirmTitle" />
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.name} — <T k="common.deleteConfirmDesc" />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <T k="common.cancel" />
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
              disabled={deleting}
            >
              {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <T k="common.delete" />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
