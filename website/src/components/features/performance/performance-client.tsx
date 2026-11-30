"use client";

// Performance reviews — client UI (Growth module)
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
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
import { MmText } from "@/components/shared/mm-text";
import { useT, T } from "@/lib/i18n";
import {
  CheckCheck,
  ClipboardList,
  Pencil,
  Plus,
  Send,
  Star,
  Trash2,
  Trophy,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

type PersonInfo = {
  id: string;
  firstName: string;
  lastName: string;
  fullNameMy: string | null;
  employeeNo: string;
};

type ReviewRow = {
  id: string;
  employeeId: string;
  reviewerId: string;
  period: string;
  rating: number | null;
  strengths: string | null;
  improvements: string | null;
  goals: string | null;
  status: string; // DRAFT | SUBMITTED | ACKNOWLEDGED
  createdAt: string;
  employee: PersonInfo;
  reviewer: PersonInfo;
};

type LiteEmployee = { id: string; name: string; employeeNo: string };

type ReviewForm = {
  employeeId: string;
  reviewerId: string;
  period: string;
  rating: string;
  strengths: string;
  improvements: string;
  goals: string;
};

type DeleteTarget = { id: string; label: string };

const EMPTY_FORM: ReviewForm = {
  employeeId: "",
  reviewerId: "",
  period: "",
  rating: "3.0",
  strengths: "",
  improvements: "",
  goals: "",
};

const ALL = "__all__";

// ─── Small presentational helpers ────────────────────────────────────

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  valueClassName,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  sub?: string;
  valueClassName?: string;
}) {
  return (
    <Card className="glass-card h-full border-0 transition-all hover:-translate-y-0.5 hover:shadow-lg">
      <div className="flex items-start justify-between gap-2 p-4 pb-1">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
      <div className="p-4 pt-0">
        <p className={`truncate text-xl font-semibold tracking-tight sm:text-2xl ${valueClassName ?? ""}`}>
          {value}
        </p>
        {sub ? <p className="mt-1 truncate text-xs text-muted-foreground">{sub}</p> : null}
      </div>
    </Card>
  );
}

/** 5 stars filled proportionally to the rating (1.0 – 5.0). */
function RatingStars({ rating }: { rating: number | null }) {
  const { t } = useT();
  if (rating == null) {
    return <span className="text-sm text-muted-foreground">—</span>;
  }
  const clamped = Math.max(0, Math.min(5, rating));
  const pct = (clamped / 5) * 100;
  return (
    <div className="flex items-center gap-2">
      <span
        className="relative inline-flex"
        role="img"
        aria-label={`${t("performance.rating")} ${clamped.toFixed(1)} / 5`}
      >
        <span className="flex gap-0.5 text-muted-foreground/30">
          {[1, 2, 3, 4, 5].map((n) => (
            <Star key={n} className="h-4 w-4 shrink-0" aria-hidden="true" />
          ))}
        </span>
        <span
          className="absolute inset-y-0 left-0 flex gap-0.5 overflow-hidden text-primary"
          style={{ width: `${pct}%` }}
          aria-hidden="true"
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <Star key={n} className="h-4 w-4 shrink-0 fill-current" />
          ))}
        </span>
      </span>
      <span className="text-sm tabular-nums text-muted-foreground">{clamped.toFixed(1)}</span>
    </div>
  );
}

function ReviewStatusBadge({ status }: { status: string }) {
  const { t } = useT();
  if (status === "DRAFT") {
    return (
      <Badge variant="outline" className="text-muted-foreground">
        {t("status.DRAFT")}
      </Badge>
    );
  }
  if (status === "SUBMITTED") {
    return <Badge variant="warning">{t("status.SUBMITTED")}</Badge>;
  }
  return <Badge variant="success">{t("status.ACKNOWLEDGED")}</Badge>;
}

function PersonCell({ person }: { person: PersonInfo | null }) {
  const { bi } = useT();
  if (!person) return <span className="text-muted-foreground">—</span>;
  const name = bi(`${person.firstName} ${person.lastName}`.trim(), person.fullNameMy);
  return (
    <div className="min-w-0">
      <div className="truncate font-medium">
        <MmText>{name}</MmText>
      </div>
      <div className="text-xs text-muted-foreground">{person.employeeNo}</div>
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

// ─── Main component ──────────────────────────────────────────────────

export function PerformanceClient({ canManage }: { canManage: boolean }) {
  const { t, isMy } = useT();
  const { toast } = useToast();

  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [employeeFilter, setEmployeeFilter] = useState<string>(ALL);
  const [liteEmployees, setLiteEmployees] = useState<LiteEmployee[]>([]);

  // Dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ReviewRow | null>(null);
  const [form, setForm] = useState<ReviewForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Initial load — reviews for the current filter + cheap employee list
  useEffect(() => {
    const qs = employeeFilter === ALL ? "" : `?employeeId=${encodeURIComponent(employeeFilter)}`;
    setLoading(true);
    fetch(`/api/performance${qs}`)
      .then((r) => r.json())
      .then((data: { reviews?: ReviewRow[] }) => {
        if (Array.isArray(data.reviews)) setReviews(data.reviews);
      })
      .catch(() => {
        toast({ title: t("common.error"), variant: "destructive" });
      })
      .finally(() => setLoading(false));
  }, [employeeFilter]);

  useEffect(() => {
    fetch("/api/employees-lite")
      .then((r) => r.json())
      .then((data: { employees?: LiteEmployee[] }) => {
        if (Array.isArray(data.employees)) setLiteEmployees(data.employees);
      })
      .catch(() => {});
  }, []);

  function reloadReviews() {
    const qs = employeeFilter === ALL ? "" : `?employeeId=${encodeURIComponent(employeeFilter)}`;
    fetch(`/api/performance${qs}`)
      .then((r) => r.json())
      .then((data: { reviews?: ReviewRow[] }) => {
        if (Array.isArray(data.reviews)) setReviews(data.reviews);
      })
      .catch(() => {});
  }

  // ── Stats ──
  const stats = useMemo(() => {
    const rated = reviews.filter((r) => r.rating != null);
    const avg =
      rated.length > 0 ? rated.reduce((sum, r) => sum + (r.rating ?? 0), 0) / rated.length : null;

    // Top performer = highest mean rating (ties resolved by first occurrence)
    const byEmployee = new Map<string, { name: string; nameMy: string | null; sum: number; count: number }>();
    for (const r of rated) {
      const entry = byEmployee.get(r.employeeId);
      const full = `${r.employee.firstName} ${r.employee.lastName}`.trim();
      if (entry) {
        entry.sum += r.rating ?? 0;
        entry.count += 1;
      } else {
        byEmployee.set(r.employeeId, { name: full, nameMy: r.employee.fullNameMy, sum: r.rating ?? 0, count: 1 });
      }
    }
    let top: { name: string; nameMy: string | null; avg: number } | null = null;
    for (const entry of byEmployee.values()) {
      const avgOf = entry.sum / entry.count;
      if (!top || avgOf > top.avg) top = { name: entry.name, nameMy: entry.nameMy, avg: avgOf };
    }

    return {
      avgDisplay: avg != null ? avg.toFixed(1) : "—",
      avgSub: rated.length > 0 ? `${rated.length} ${t("performance.reviewsCount")}` : undefined,
      reviewsCount: reviews.length,
      topName: top ? top.name : "—",
      topNameMy: top?.nameMy ?? null,
      topSub: top ? `${t("performance.avgRating")} ${top.avg.toFixed(1)}` : undefined,
      submitted: reviews.filter((r) => r.status === "SUBMITTED").length,
    };
  }, [reviews, t]);

  // ── Dialog ──
  function openDialog(review?: ReviewRow) {
    setEditing(review ?? null);
    setForm(
      review
        ? {
            employeeId: review.employeeId,
            reviewerId: review.reviewerId,
            period: review.period,
            rating: review.rating != null ? review.rating.toFixed(1) : "3.0",
            strengths: review.strengths ?? "",
            improvements: review.improvements ?? "",
            goals: review.goals ?? "",
          }
        : {
            ...EMPTY_FORM,
            // Default reviewer to the first employee in the picker
            reviewerId: liteEmployees[0]?.id ?? "",
          }
    );
    setDialogOpen(true);
  }

  async function saveReview() {
    if (!form.employeeId) {
      toast({ title: t("performance.reviewee"), description: t("common.required"), variant: "destructive" });
      return;
    }
    if (!form.reviewerId) {
      toast({ title: t("performance.reviewer"), description: t("common.required"), variant: "destructive" });
      return;
    }
    if (!form.period.trim()) {
      toast({ title: t("performance.reviewPeriod"), description: t("common.required"), variant: "destructive" });
      return;
    }
    const rating = Number(form.rating);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      toast({ title: t("performance.ratingValue"), description: "1.0 – 5.0", variant: "destructive" });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        employeeId: form.employeeId,
        reviewerId: form.reviewerId,
        period: form.period.trim(),
        rating: Math.round(rating * 10) / 10,
        strengths: form.strengths.trim() || null,
        improvements: form.improvements.trim() || null,
        goals: form.goals.trim() || null,
      };
      const res = await fetch(editing ? `/api/performance/${editing.id}` : "/api/performance", {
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
      reloadReviews();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  // ── Workflow actions ──
  async function runAction(review: ReviewRow, action: "SUBMIT" | "ACKNOWLEDGE") {
    setActionBusyId(review.id);
    try {
      const res = await fetch(`/api/performance/${review.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "", variant: "destructive" });
        return;
      }
      toast({ title: action === "SUBMIT" ? t("performance.submit") : t("performance.acknowledge") });
      reloadReviews();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setActionBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/performance/${deleteTarget.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "", variant: "destructive" });
        return;
      }
      toast({ title: t("common.deleted") });
      setDeleteTarget(null);
      reloadReviews();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  }

  const actionBtn =
    "h-11 w-11 text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:text-foreground sm:h-8 sm:w-8";

  const tableCols = canManage ? 6 : 5;

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-6">
      {/* ── Header ── */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            <T k="performance.title" />
          </h1>
          <p className="text-sm text-muted-foreground">
            <T k="performance.subtitle" />
          </p>
        </div>
        {canManage && (
          <Button onClick={() => openDialog()} className="h-11 sm:h-9">
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            <T k="performance.newReview" />
          </Button>
        )}
      </div>

      {/* ── Stats ── */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard icon={Star} label={t("performance.avgRating")} value={stats.avgDisplay} sub={stats.avgSub} />
        <StatCard icon={ClipboardList} label={t("performance.reviewsCount")} value={String(stats.reviewsCount)} />
        <StatCard
          icon={Trophy}
          label={t("performance.topPerformers")}
          value={isMy && stats.topNameMy ? stats.topNameMy : stats.topName}
          sub={stats.topSub}
        />
        <StatCard icon={Send} label={t("status.SUBMITTED")} value={String(stats.submitted)} />
      </div>

      {/* ── Table ── */}
      <Card className="glass-card border-0 p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="w-full sm:max-w-xs">
            <Select value={employeeFilter} onValueChange={setEmployeeFilter}>
              <SelectTrigger aria-label={t("performance.employeeFilter")} className="h-11 sm:h-9">
                <Users className="mr-1.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <SelectValue placeholder={t("common.selectEmployee")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{t("common.all")}</SelectItem>
                {liteEmployees.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.name} · {e.employeeNo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow>
                <TableHead>{t("performance.reviewee")}</TableHead>
                <TableHead>{t("performance.reviewer")}</TableHead>
                <TableHead>{t("common.period")}</TableHead>
                <TableHead>{t("performance.rating")}</TableHead>
                <TableHead>{t("common.status")}</TableHead>
                {canManage && <TableHead className="text-right">{t("common.actions")}</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableSkeletonRows cols={tableCols} />
              ) : reviews.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={tableCols}>
                    <div className="flex flex-col items-center justify-center gap-2 px-4 py-14 text-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
                        <ClipboardList className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                      </div>
                      <p className="text-sm font-medium">
                        <T k="performance.empty" />
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                reviews.map((r) => {
                  const employeeLabel = `${r.employee.firstName} ${r.employee.lastName}`.trim();
                  const isDraft = r.status === "DRAFT";
                  const isSubmitted = r.status === "SUBMITTED";
                  return (
                    <TableRow key={r.id}>
                      <TableCell>
                        <PersonCell person={r.employee} />
                      </TableCell>
                      <TableCell>
                        <PersonCell person={r.reviewer} />
                      </TableCell>
                      <TableCell>
                        <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                          {r.period}
                        </code>
                      </TableCell>
                      <TableCell>
                        <RatingStars rating={r.rating} />
                      </TableCell>
                      <TableCell>
                        <ReviewStatusBadge status={r.status} />
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            {isDraft && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className={actionBtn}
                                aria-label={`${t("common.edit")} — ${employeeLabel}`}
                                title={t("common.edit")}
                                onClick={() => openDialog(r)}
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            )}
                            {isDraft && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className={actionBtn}
                                aria-label={`${t("performance.submit")} — ${employeeLabel}`}
                                title={t("performance.submit")}
                                disabled={actionBusyId === r.id}
                                onClick={() => runAction(r, "SUBMIT")}
                              >
                                <Send className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            )}
                            {isSubmitted && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className={actionBtn}
                                aria-label={`${t("performance.acknowledge")} — ${employeeLabel}`}
                                title={t("performance.acknowledge")}
                                disabled={actionBusyId === r.id}
                                onClick={() => runAction(r, "ACKNOWLEDGE")}
                              >
                                <CheckCheck className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            )}
                            {isDraft && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className={`${actionBtn} hover:text-destructive focus-visible:text-destructive`}
                                aria-label={`${t("common.delete")} — ${employeeLabel}`}
                                title={t("common.delete")}
                                onClick={() =>
                                  setDeleteTarget({
                                    id: r.id,
                                    label: `${employeeLabel} · ${r.period}`,
                                  })
                                }
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* ── New / Edit dialog ── */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? <T k="performance.editReview" /> : <T k="performance.newReview" />}
            </DialogTitle>
            <DialogDescription className="sr-only">
              <T k="performance.subtitle" />
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="review-employee">{t("performance.reviewee")}</Label>
                <Select
                  value={form.employeeId}
                  onValueChange={(v) => setForm((f) => ({ ...f, employeeId: v }))}
                >
                  <SelectTrigger id="review-employee" className="h-11 sm:h-9">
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
              </div>
              <div className="space-y-2">
                <Label htmlFor="review-reviewer">{t("performance.reviewer")}</Label>
                <Select
                  value={form.reviewerId}
                  onValueChange={(v) => setForm((f) => ({ ...f, reviewerId: v }))}
                >
                  <SelectTrigger id="review-reviewer" className="h-11 sm:h-9">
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
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="review-period">{t("performance.reviewPeriod")}</Label>
                <Input
                  id="review-period"
                  value={form.period}
                  onChange={(e) => setForm((f) => ({ ...f, period: e.target.value }))}
                  placeholder="2025-H1"
                  className="h-11 sm:h-9"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="review-rating">{t("performance.ratingValue")}</Label>
                <Input
                  id="review-rating"
                  type="number"
                  inputMode="decimal"
                  min={1}
                  max={5}
                  step={0.1}
                  value={form.rating}
                  onChange={(e) => setForm((f) => ({ ...f, rating: e.target.value }))}
                  className="h-11 sm:h-9"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="review-strengths">{t("performance.strengths")}</Label>
              <Textarea
                id="review-strengths"
                rows={3}
                value={form.strengths}
                onChange={(e) => setForm((f) => ({ ...f, strengths: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="review-improvements">{t("performance.improvements")}</Label>
              <Textarea
                id="review-improvements"
                rows={3}
                value={form.improvements}
                onChange={(e) => setForm((f) => ({ ...f, improvements: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="review-goals">{t("performance.goals")}</Label>
              <Textarea
                id="review-goals"
                rows={3}
                value={form.goals}
                onChange={(e) => setForm((f) => ({ ...f, goals: e.target.value }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" className="h-11 sm:h-9" onClick={() => setDialogOpen(false)}>
              <T k="common.cancel" />
            </Button>
            <Button onClick={saveReview} disabled={saving} className="h-11 sm:h-9">
              {editing ? <T k="common.saveChanges" /> : <T k="common.create" />}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete confirmation ── */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <T k="common.deleteConfirmTitle" />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <T k="common.deleteConfirmDesc" />
              {deleteTarget ? ` (${deleteTarget.label})` : ""}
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
