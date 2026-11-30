"use client";

// Training — client UI (Growth module): programs card grid + enrollment management
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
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
import { MmText } from "@/components/shared/mm-text";
import { useT, T } from "@/lib/i18n";
import { formatDate } from "@/lib/constants";
import {
  CalendarDays,
  GraduationCap,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

type InstructorInfo = { id: string; name: string; nameMy: string | null };

type TrainingRow = {
  id: string;
  title: string;
  titleMy: string | null;
  description: string | null;
  instructor: InstructorInfo | null;
  startDate: string;
  endDate: string;
  location: string | null;
  capacity: number;
  status: string; // PLANNED | ONGOING | COMPLETED | CANCELLED
  _count: { enrollments: number }; // active (non-dropped) count
};

type PersonInfo = {
  id: string;
  firstName: string;
  lastName: string;
  fullNameMy: string | null;
  employeeNo: string;
};

type EnrollmentRow = {
  id: string;
  trainingId: string;
  employeeId: string;
  status: string; // ENROLLED | COMPLETED | DROPPED
  score: number | null;
  certificateUrl: string | null;
  completedAt: string | null;
  createdAt: string;
  employee: PersonInfo;
};

type LiteEmployee = { id: string; name: string; employeeNo: string };

type TrainingForm = {
  title: string;
  titleMy: string;
  description: string;
  instructorId: string; // "__none__" sentinel or user id
  startDate: string;
  endDate: string;
  location: string;
  capacity: string;
  status: string;
};

const NONE = "__none__";
const ALL = "__all__";

const EMPTY_FORM: TrainingForm = {
  title: "",
  titleMy: "",
  description: "",
  instructorId: NONE,
  startDate: "",
  endDate: "",
  location: "",
  capacity: "20",
  status: "PLANNED",
};

const TRAINING_STATUSES = ["PLANNED", "ONGOING", "COMPLETED", "CANCELLED"] as const;

const STATUS_VARIANT: Record<string, "success" | "info" | "secondary" | "outline" | "destructive"> = {
  PLANNED: "info",
  ONGOING: "success",
  COMPLETED: "secondary",
  CANCELLED: "destructive",
};

const ENROLLMENT_VARIANT: Record<string, "success" | "secondary" | "outline"> = {
  ENROLLED: "success",
  COMPLETED: "secondary",
  DROPPED: "outline",
};

function toISODate(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

// ─── Small presentational helpers ────────────────────────────────────

function TrainingStatusBadge({ status }: { status: string }) {
  const { t } = useT();
  return <Badge variant={STATUS_VARIANT[status] ?? "outline"}>{t(`status.${status}`)}</Badge>;
}

function EnrollmentStatusBadge({ status }: { status: string }) {
  const { t } = useT();
  return (
    <Badge
      variant={ENROLLMENT_VARIANT[status] ?? "outline"}
      className={status === "DROPPED" ? "text-muted-foreground" : undefined}
    >
      {t(`status.${status}`)}
    </Badge>
  );
}

function MetaRow({ icon: Icon, children }: { icon: typeof Users; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </div>
  );
}

// ─── Enrollment row (inline complete + drop) ─────────────────────────

function EnrollmentItem({
  enrollment,
  onChanged,
}: {
  enrollment: EnrollmentRow;
  onChanged: () => void;
}) {
  const { t, bi } = useT();
  const { toast } = useToast();

  const [score, setScore] = useState(enrollment.score != null ? String(enrollment.score) : "");
  const [certUrl, setCertUrl] = useState(enrollment.certificateUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const employeeName = bi(
    `${enrollment.employee.firstName} ${enrollment.employee.lastName}`.trim(),
    enrollment.employee.fullNameMy
  );

  async function markCompleted() {
    setBusy(true);
    try {
      const trimmed = score.trim();
      const scoreValue = trimmed === "" ? undefined : Number(trimmed);
      if (scoreValue !== undefined && (!Number.isFinite(scoreValue) || scoreValue < 0 || scoreValue > 100)) {
        toast({ title: t("training.score"), description: "0 – 100", variant: "destructive" });
        return;
      }
      const res = await fetch(`/api/training/enrollments/${enrollment.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "COMPLETED",
          ...(scoreValue !== undefined ? { score: scoreValue } : {}),
          certificateUrl: certUrl.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "", variant: "destructive" });
        return;
      }
      toast({ title: t("training.markCompleted"), description: employeeName });
      onChanged();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  async function drop() {
    setBusy(true);
    try {
      const res = await fetch(`/api/training/enrollments/${enrollment.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "", variant: "destructive" });
        return;
      }
      toast({ title: t("training.drop"), description: employeeName });
      onChanged();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">
            <MmText>{employeeName}</MmText>
          </div>
          <div className="text-xs text-muted-foreground">{enrollment.employee.employeeNo}</div>
        </div>
        <div className="flex items-center gap-2">
          {enrollment.score != null && (
            <Badge variant="outline" className="tabular-nums">
              {t("training.score")}: {enrollment.score}
            </Badge>
          )}
          <EnrollmentStatusBadge status={enrollment.status} />
        </div>
      </div>

      {enrollment.status !== "DROPPED" && (
        <div className="mt-3 space-y-2">
          {enrollment.status === "COMPLETED" ? (
            enrollment.certificateUrl ? (
              <a
                href={enrollment.certificateUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block truncate text-xs font-medium text-primary underline-offset-2 hover:underline"
              >
                {t("training.certificateUrl")}: {enrollment.certificateUrl}
              </a>
            ) : (
              <p className="text-xs text-muted-foreground">
                {t("training.certificateUrl")}: {t("common.none")}
              </p>
            )
          ) : (
            <div className="grid gap-2 sm:grid-cols-[5rem_1fr_auto]">
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step={0.1}
                value={score}
                onChange={(e) => setScore(e.target.value)}
                placeholder={t("training.score")}
                aria-label={`${t("training.score")} — ${employeeName}`}
                className="h-11 sm:h-9"
              />
              <Input
                value={certUrl}
                onChange={(e) => setCertUrl(e.target.value)}
                placeholder={t("training.certificateUrl")}
                aria-label={`${t("training.certificateUrl")} — ${employeeName}`}
                className="h-11 sm:h-9"
              />
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={markCompleted}
                className="h-11 sm:h-9"
              >
                <UserCheck className="mr-1.5 h-4 w-4" aria-hidden="true" />
                <T k="training.markCompleted" />
              </Button>
            </div>
          )}

          <div className="flex justify-end">
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => setConfirmOpen(true)}
              className="h-11 text-destructive hover:text-destructive sm:h-8"
            >
              <Trash2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
              <T k="training.drop" />
            </Button>
          </div>
        </div>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <T k="training.drop" /> — {employeeName}
            </AlertDialogTitle>
            <AlertDialogDescription>
              <T k="training.dropConfirm" />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 sm:h-9">
              <T k="common.cancel" />
            </AlertDialogCancel>
            <AlertDialogAction
              className="h-11 bg-destructive text-white hover:bg-destructive/90 sm:h-9"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                drop();
              }}
            >
              <T k="common.confirm" />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────

export function TrainingClient() {
  const { t, bi, isMy } = useT();
  const { toast } = useToast();

  const [trainings, setTrainings] = useState<TrainingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>(ALL);
  const [instructors, setInstructors] = useState<InstructorInfo[]>([]);
  const [liteEmployees, setLiteEmployees] = useState<LiteEmployee[]>([]);

  // New / Edit dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<TrainingRow | null>(null);
  const [form, setForm] = useState<TrainingForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Enrollments dialog
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [enrollTraining, setEnrollTraining] = useState<TrainingRow | null>(null);
  const [enrollments, setEnrollments] = useState<EnrollmentRow[]>([]);
  const [enrollmentsLoading, setEnrollmentsLoading] = useState(false);
  const [enrolledCount, setEnrolledCount] = useState(0);
  const [enrollEmployeeId, setEnrollEmployeeId] = useState("");
  const [enrolling, setEnrolling] = useState(false);

  const loadTrainings = useCallback(() => {
    fetch("/api/training")
      .then((r) => r.json())
      .then((data: { trainings?: TrainingRow[] }) => {
        if (Array.isArray(data.trainings)) setTrainings(data.trainings);
      })
      .catch(() => {
        toast({ title: t("common.error"), variant: "destructive" });
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadTrainings();
    fetch("/api/training/instructors")
      .then((r) => r.json())
      .then((data: { instructors?: InstructorInfo[] }) => {
        if (Array.isArray(data.instructors)) setInstructors(data.instructors);
      })
      .catch(() => {});
    fetch("/api/employees-lite")
      .then((r) => r.json())
      .then((data: { employees?: LiteEmployee[] }) => {
        if (Array.isArray(data.employees)) setLiteEmployees(data.employees);
      })
      .catch(() => {});
  }, [loadTrainings]);

  // ── New / Edit dialog ──
  function openDialog(training?: TrainingRow) {
    setEditing(training ?? null);
    setForm(
      training
        ? {
            title: training.title,
            titleMy: training.titleMy ?? "",
            description: training.description ?? "",
            instructorId: training.instructor?.id ?? NONE,
            startDate: toISODate(training.startDate),
            endDate: toISODate(training.endDate),
            location: training.location ?? "",
            capacity: String(training.capacity),
            status: training.status,
          }
        : { ...EMPTY_FORM }
    );
    setDialogOpen(true);
  }

  async function saveTraining() {
    if (form.title.trim().length < 2) {
      toast({ title: t("common.title"), description: t("common.required"), variant: "destructive" });
      return;
    }
    if (!form.startDate || !form.endDate) {
      toast({ title: t("training.startDate"), description: t("common.required"), variant: "destructive" });
      return;
    }
    if (new Date(form.endDate).getTime() < new Date(form.startDate).getTime()) {
      toast({ title: t("training.endDate"), description: t("common.error"), variant: "destructive" });
      return;
    }
    const capacity = Number(form.capacity);
    if (!Number.isInteger(capacity) || capacity < 1) {
      toast({ title: t("training.capacity"), description: "≥ 1", variant: "destructive" });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        titleMy: form.titleMy.trim() || null,
        description: form.description.trim() || null,
        instructorId: form.instructorId === NONE ? null : form.instructorId,
        startDate: form.startDate,
        endDate: form.endDate,
        location: form.location.trim() || null,
        capacity,
        status: form.status,
      };
      const res = await fetch(editing ? `/api/training/${editing.id}` : "/api/training", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "", variant: "destructive" });
        return;
      }
      toast({ title: editing ? t("common.updated") : t("common.created") });
      setDialogOpen(false);
      loadTrainings();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/training/${deleteTarget.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "", variant: "destructive" });
        return;
      }
      toast({ title: t("common.deleted"), description: deleteTarget.title });
      setDeleteTarget(null);
      loadTrainings();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  }

  // ── Enrollments ──
  const loadEnrollments = useCallback(
    (trainingId: string) => {
      setEnrollmentsLoading(true);
      fetch(`/api/training/${trainingId}/enrollments`)
        .then((r) => r.json())
        .then(
          (data: { enrollments?: EnrollmentRow[]; capacity?: number; enrolledCount?: number }) => {
            if (Array.isArray(data.enrollments)) setEnrollments(data.enrollments);
            if (typeof data.enrolledCount === "number") setEnrolledCount(data.enrolledCount);
          }
        )
        .catch(() => {})
        .finally(() => setEnrollmentsLoading(false));
    },
    []
  );

  function openEnrollments(training: TrainingRow) {
    setEnrollTraining(training);
    setEnrollEmployeeId("");
    setEnrollOpen(true);
    setEnrollments([]);
    setEnrolledCount(training._count.enrollments);
    loadEnrollments(training.id);
  }

  function reloadEnrollments() {
    if (enrollTraining) loadEnrollments(enrollTraining.id);
    loadTrainings(); // refresh active counts on the cards
  }

  async function enroll() {
    if (!enrollTraining || !enrollEmployeeId) return;
    setEnrolling(true);
    try {
      const res = await fetch(`/api/training/${enrollTraining.id}/enrollments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: enrollEmployeeId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "", variant: "destructive" });
        return;
      }
      toast({ title: t("training.enrollEmployee") });
      setEnrollEmployeeId("");
      reloadEnrollments();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setEnrolling(false);
    }
  }

  const filtered = statusFilter === ALL ? trainings : trainings.filter((tr) => tr.status === statusFilter);
  const isFull = enrollTraining != null && enrolledCount >= enrollTraining.capacity;

  const actionBtn =
    "h-11 w-11 text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:text-foreground sm:h-8 sm:w-8";

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-6">
      {/* ── Header ── */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            <T k="training.title" />
          </h1>
          <p className="text-sm text-muted-foreground">
            <T k="training.subtitle" />
          </p>
        </div>
        <Button onClick={() => openDialog()} className="h-11 sm:h-9">
          <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
          <T k="training.newTraining" />
        </Button>
      </div>

      {/* ── Toolbar ── */}
      <Card className="glass-card border-0 p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-sm font-medium">
            <GraduationCap className="h-5 w-5 text-primary" aria-hidden="true" />
            {trainings.length} <T k="training.title" />
          </div>
          <div className="w-full sm:max-w-xs">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger aria-label={t("common.status")} className="h-11 sm:h-9">
                <SelectValue placeholder={t("common.allStatuses")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{t("common.allStatuses")}</SelectItem>
                {TRAINING_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {t(`status.${s}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      {/* ── Responsive card grid ── */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="glass-card border-0 p-4 sm:p-6">
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="mt-4 h-4 w-full" />
              <Skeleton className="mt-2 h-4 w-3/4" />
              <Skeleton className="mt-4 h-9 w-full" />
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="glass-card border-0 p-4 sm:p-6">
          <div className="flex flex-col items-center justify-center gap-2 px-4 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <GraduationCap className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="text-sm font-medium">
              <T k="training.empty" />
            </p>
          </div>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((tr) => {
            const title = bi(tr.title, tr.titleMy);
            const instructorName = tr.instructor ? bi(tr.instructor.name, tr.instructor.nameMy) : null;
            const active = tr._count.enrollments;
            const full = active >= tr.capacity;
            return (
              <Card key={tr.id} className="glass-card flex h-full flex-col border-0 p-4 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="min-w-0 text-base font-semibold leading-snug">
                    <MmText>{title}</MmText>
                  </h3>
                  <TrainingStatusBadge status={tr.status} />
                </div>

                {tr.description && (
                  <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{tr.description}</p>
                )}

                <div className="mt-4 grid gap-2">
                  <MetaRow icon={Users}>{instructorName ?? "—"}</MetaRow>
                  <MetaRow icon={CalendarDays}>
                    {formatDate(tr.startDate)} – {formatDate(tr.endDate)}
                  </MetaRow>
                  <MetaRow icon={MapPin}>{tr.location ?? "—"}</MetaRow>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <Badge variant={full ? "destructive" : "secondary"} className="tabular-nums">
                    {active}/{tr.capacity}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {full ? t("training.full") : `${tr.capacity - active} ${t("training.seatsLeft")}`}
                  </span>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t pt-3">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-11 sm:h-8"
                    onClick={() => openEnrollments(tr)}
                  >
                    <Users className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    <T k="training.enrollments" />
                    <Badge variant="secondary" className="ml-1 tabular-nums">
                      {active}
                    </Badge>
                  </Button>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className={actionBtn}
                      aria-label={`${t("common.edit")} — ${title}`}
                      title={t("common.edit")}
                      onClick={() => openDialog(tr)}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className={`${actionBtn} hover:text-destructive focus-visible:text-destructive`}
                      aria-label={`${t("common.delete")} — ${title}`}
                      title={t("common.delete")}
                      onClick={() => setDeleteTarget({ id: tr.id, title })}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* ── New / Edit dialog ── */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? <T k="training.editTraining" /> : <T k="training.newTraining" />}</DialogTitle>
            <DialogDescription className="sr-only">
              <T k="training.subtitle" />
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4">
            <div className="space-y-2">
              <Label htmlFor="training-title">{t("common.title")}</Label>
              <Input
                id="training-title"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                className="h-11 sm:h-9"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="training-titleMy">{t("training.titleMy")}</Label>
              <Input
                id="training-titleMy"
                value={form.titleMy}
                onChange={(e) => setForm((f) => ({ ...f, titleMy: e.target.value }))}
                className={`h-11 sm:h-9 ${isMy ? "mm-text" : ""}`}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="training-description">{t("common.description")}</Label>
              <Textarea
                id="training-description"
                rows={3}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="training-instructor">{t("training.instructor")}</Label>
              <Select
                value={form.instructorId}
                onValueChange={(v) => setForm((f) => ({ ...f, instructorId: v }))}
              >
                <SelectTrigger id="training-instructor" className="h-11 sm:h-9">
                  <SelectValue placeholder={t("common.select")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("common.none")}</SelectItem>
                  {instructors.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {isMy && u.nameMy ? u.nameMy : u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="training-start">{t("training.startDate")}</Label>
                <Input
                  id="training-start"
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                  className="h-11 sm:h-9"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="training-end">{t("training.endDate")}</Label>
                <Input
                  id="training-end"
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
                  className="h-11 sm:h-9"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="training-location">{t("training.location")}</Label>
                <Input
                  id="training-location"
                  value={form.location}
                  onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                  className="h-11 sm:h-9"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="training-capacity">{t("training.capacity")}</Label>
                <Input
                  id="training-capacity"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  value={form.capacity}
                  onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))}
                  className="h-11 sm:h-9"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="training-status">{t("common.status")}</Label>
              <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}>
                <SelectTrigger id="training-status" className="h-11 sm:h-9">
                  <SelectValue placeholder={t("common.status")} />
                </SelectTrigger>
                <SelectContent>
                  {TRAINING_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`status.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" className="h-11 sm:h-9" onClick={() => setDialogOpen(false)}>
              <T k="common.cancel" />
            </Button>
            <Button onClick={saveTraining} disabled={saving} className="h-11 sm:h-9">
              {editing ? <T k="common.saveChanges" /> : <T k="common.create" />}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Manage enrollments dialog ── */}
      <Dialog open={enrollOpen} onOpenChange={setEnrollOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              <T k="training.enrollments" />
              {enrollTraining ? ` — ${bi(enrollTraining.title, enrollTraining.titleMy)}` : ""}
            </DialogTitle>
            <DialogDescription className="sr-only">
              <T k="training.subtitle" />
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isFull ? "destructive" : "secondary"} className="tabular-nums">
              {enrolledCount}/{enrollTraining?.capacity ?? 0}
            </Badge>
            {isFull && (
              <Badge variant="destructive">
                <T k="training.full" />
              </Badge>
            )}
          </div>

          {/* Enroll row */}
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <Select
              value={enrollEmployeeId}
              onValueChange={setEnrollEmployeeId}
              disabled={isFull || enrolling}
            >
              <SelectTrigger aria-label={t("common.selectEmployee")} className="h-11 sm:h-9">
                <SelectValue placeholder={t("common.selectEmployee")} />
              </SelectTrigger>
              <SelectContent>
                {liteEmployees.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.name} · {e.employeeNo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={enroll} disabled={isFull || enrolling || !enrollEmployeeId} className="h-11 sm:h-9">
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              <T k="training.enrollEmployee" />
            </Button>
          </div>

          {/* Enrollment list */}
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {enrollmentsLoading ? (
              <>
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full rounded-lg" />
                ))}
              </>
            ) : enrollments.length === 0 ? (
              <p className="px-1 py-8 text-center text-sm text-muted-foreground">
                <T k="training.noEnrollments" />
              </p>
            ) : (
              enrollments.map((en) => (
                <EnrollmentItem key={en.id} enrollment={en} onChanged={reloadEnrollments} />
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Delete training confirmation ── */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <T k="common.deleteConfirmTitle" />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <T k="common.deleteConfirmDesc" />
              {deleteTarget ? ` (${deleteTarget.title})` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 sm:h-9">
              <T k="common.cancel" />
            </AlertDialogCancel>
            <AlertDialogAction
              className="h-11 bg-destructive text-white hover:bg-destructive/90 sm:h-9"
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
            >
              <T k="common.delete" />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
