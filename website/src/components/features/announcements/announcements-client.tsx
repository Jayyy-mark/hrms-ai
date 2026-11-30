"use client";

// Announcements module client UI — responsive card grid with pin / active controls
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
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
import { useToast } from "@/hooks/use-toast";
import { T, useT } from "@/lib/i18n";
import { yangonDateString } from "@/lib/yangon-time";
import { cn } from "@/lib/utils";
import { Loader2, Megaphone, Pencil, Pin, Plus, Trash2 } from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

type AnnouncementRow = {
  id: string;
  title: string;
  titleMy: string | null;
  content: string;
  contentMy: string | null;
  isPinned: boolean;
  isActive: boolean;
  createdAt: string;
  createdBy: { name: string } | null;
};

type AnnForm = {
  title: string;
  titleMy: string;
  content: string;
  contentMy: string;
  isPinned: boolean;
  isActive: boolean;
};

// ─── Constants + helpers ─────────────────────────────────────────────

const EMPTY_ANN_FORM: AnnForm = {
  title: "",
  titleMy: "",
  content: "",
  contentMy: "",
  isPinned: false,
  isActive: true,
};

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Deterministic "06 Nov 2025" formatting of a stored instant, shown in Yangon time. */
function formatYangonDate(iso: string): string {
  const shifted = new Date(new Date(iso).getTime() + 6.5 * 3600000);
  return `${String(shifted.getUTCDate()).padStart(2, "0")} ${MONTHS_SHORT[shifted.getUTCMonth()]} ${shifted.getUTCFullYear()}`;
}

// ─── Main component ──────────────────────────────────────────────────

export function AnnouncementsClient({ canManage }: { canManage: boolean }) {
  const { t, bi, isMy } = useT();
  const { toast } = useToast();

  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AnnouncementRow | null>(null);
  const [form, setForm] = useState<AnnForm>(EMPTY_ANN_FORM);
  const [saving, setSaving] = useState(false);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<AnnouncementRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Inline toggle busy state
  const [busyId, setBusyId] = useState<string | null>(null);

  // Initial load — setState only inside fetch callbacks
  useEffect(() => {
    fetch("/api/announcements")
      .then((r) => r.json())
      .then((data: { announcements?: AnnouncementRow[] }) => {
        if (Array.isArray(data.announcements)) setAnnouncements(data.announcements);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function reloadAnnouncements() {
    fetch("/api/announcements")
      .then((r) => r.json())
      .then((data: { announcements?: AnnouncementRow[] }) => {
        if (Array.isArray(data.announcements)) setAnnouncements(data.announcements);
      })
      .catch(() => {});
  }

  // ── Dialog + save ──
  function openDialog(announcement?: AnnouncementRow) {
    setEditing(announcement ?? null);
    setForm(
      announcement
        ? {
            title: announcement.title,
            titleMy: announcement.titleMy ?? "",
            content: announcement.content,
            contentMy: announcement.contentMy ?? "",
            isPinned: announcement.isPinned,
            isActive: announcement.isActive,
          }
        : { ...EMPTY_ANN_FORM }
    );
    setDialogOpen(true);
  }

  async function saveAnnouncement() {
    const title = form.title.trim();
    if (title.length < 2) {
      toast({ title: t("common.title"), description: t("common.required"), variant: "destructive" });
      return;
    }
    if (!form.content.trim()) {
      toast({ title: t("announcements.content"), description: t("common.required"), variant: "destructive" });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title,
        titleMy: form.titleMy.trim() || null,
        content: form.content.trim(),
        contentMy: form.contentMy.trim() || null,
        isPinned: form.isPinned,
        isActive: form.isActive,
      };
      const res = await fetch(editing ? `/api/announcements/${editing.id}` : "/api/announcements", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: editing ? t("common.updated") : t("common.created"), description: title });
      setDialogOpen(false);
      reloadAnnouncements();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  // ── Inline toggles (pin / active) ──
  async function patchAnnouncement(announcement: AnnouncementRow, payload: { isPinned?: boolean; isActive?: boolean }) {
    setBusyId(announcement.id);
    try {
      const res = await fetch(`/api/announcements/${announcement.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      setAnnouncements((prev) =>
        prev.map((a) => (a.id === announcement.id ? { ...a, ...payload } : a))
      );
      // Re-sort so pinned items move to the top
      setAnnouncements((prev) =>
        [...prev].sort(
          (a, b) =>
            Number(b.isPinned) - Number(a.isPinned) ||
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        )
      );
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  }

  // ── Delete ──
  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/announcements/${deleteTarget.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: t("common.deleted"), description: deleteTarget.title });
      setDeleteTarget(null);
      reloadAnnouncements();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* ── Toolbar ── */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <p className="text-sm text-muted-foreground">
          {loading ? "…" : `${announcements.length}`}
        </p>
        {canManage && (
          <Button onClick={() => openDialog()} className="w-full sm:ml-auto sm:w-auto">
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            <T k="announcements.new" />
          </Button>
        )}
      </div>

      {/* ── Card grid ── */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      ) : announcements.length === 0 ? (
        <Card className="glass-card border-0 p-4 sm:p-6">
          <div className="flex flex-col items-center justify-center gap-2 px-4 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <Megaphone className="h-6 w-6 text-muted-foreground" aria-hidden />
            </div>
            <p className="text-sm font-medium">{t("announcements.empty")}</p>
          </div>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {announcements.map((a) => (
            <Card key={a.id} className="glass-card border-0 p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2">
                  <Pin
                    aria-hidden
                    className={cn(
                      "mt-0.5 h-4 w-4 shrink-0",
                      a.isPinned ? "fill-current text-primary" : "text-muted-foreground/60"
                    )}
                  />
                  <div className="min-w-0">
                    <h3 className={cn("truncate text-sm font-semibold leading-snug", isMy && "mm-text")}>
                      {bi(a.title, a.titleMy)}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      <T k="announcements.publishedOn" /> {formatYangonDate(a.createdAt)}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Badge variant={a.isActive ? "secondary" : "outline"} className="shrink-0">
                    {a.isActive ? <T k="common.active" /> : <T k="common.inactive" />}
                  </Badge>
                  {canManage && (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:text-foreground"
                        aria-label={`${t("common.edit")}: ${a.title}`}
                        title={t("common.edit")}
                        onClick={() => openDialog(a)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:text-foreground"
                        aria-label={`${t("common.delete")}: ${a.title}`}
                        title={t("common.delete")}
                        onClick={() => setDeleteTarget(a)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </div>
              </div>

              <p className={cn("mt-3 line-clamp-3 min-h-[3.75rem] text-sm text-muted-foreground", isMy && "mm-text")}>
                {bi(a.content, a.contentMy)}
              </p>

              {canManage && (
                <div className="mt-4 flex items-center justify-between gap-3 border-t pt-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-9 gap-1.5 px-2"
                    onClick={() => patchAnnouncement(a, { isPinned: !a.isPinned })}
                    disabled={busyId === a.id}
                  >
                    {busyId === a.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    ) : (
                      <Pin className={cn("h-4 w-4", a.isPinned && "fill-current")} aria-hidden />
                    )}
                    {a.isPinned ? <T k="announcements.unpin" /> : <T k="announcements.pin" />}
                  </Button>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {a.isActive ? <T k="common.active" /> : <T k="common.inactive" />}
                    </span>
                    <Switch
                      checked={a.isActive}
                      disabled={busyId === a.id}
                      onCheckedChange={(v) => patchAnnouncement(a, { isActive: v })}
                      aria-label={`${a.title}: ${a.isActive ? t("common.active") : t("common.inactive")}`}
                    />
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* ── Create/edit dialog ── */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? t("announcements.edit") : t("announcements.new")}</DialogTitle>
            <DialogDescription>{t("announcements.dialogHint")}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="ann-title"><T k="common.title" /> *</Label>
              <Input
                id="ann-title"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                autoComplete="off"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ann-title-my"><T k="announcements.titleMy" /></Label>
              <Input
                id="ann-title-my"
                value={form.titleMy}
                onChange={(e) => setForm((f) => ({ ...f, titleMy: e.target.value }))}
                className={cn(isMy && "mm-text")}
                autoComplete="off"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ann-content"><T k="announcements.content" /> *</Label>
              <Textarea
                id="ann-content"
                rows={4}
                value={form.content}
                onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ann-content-my"><T k="announcements.contentMy" /></Label>
              <Textarea
                id="ann-content-my"
                rows={4}
                value={form.contentMy}
                onChange={(e) => setForm((f) => ({ ...f, contentMy: e.target.value }))}
                className={cn(isMy && "mm-text")}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <Label htmlFor="ann-pinned" className="text-sm font-normal">
                  <T k="announcements.pin" />
                </Label>
                <Switch
                  id="ann-pinned"
                  checked={form.isPinned}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, isPinned: v }))}
                />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <Label htmlFor="ann-active" className="text-sm font-normal">
                  <T k="common.active" />
                </Label>
                <Switch
                  id="ann-active"
                  checked={form.isActive}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, isActive: v }))}
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              <T k="common.cancel" />
            </Button>
            <Button onClick={saveAnnouncement} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {editing ? <T k="common.saveChanges" /> : <T k="common.create" />}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete confirm ── */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle><T k="common.deleteConfirmTitle" /></AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget && (
                <>
                  <span className={cn("font-medium", isMy && "mm-text")}>
                    {bi(deleteTarget.title, deleteTarget.titleMy)}
                  </span>
                  {" — "}
                  <T k="common.deleteConfirmDesc" />
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel><T k="common.cancel" /></AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deleting}
              className="bg-destructive text-white hover:bg-destructive/90"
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
