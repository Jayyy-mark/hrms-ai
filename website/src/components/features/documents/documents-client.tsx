"use client";

// Documents module — upload, categorize and track employee documents with expiry alerts.
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
import { useT, T } from "@/lib/i18n";
import { MmText } from "@/components/shared/mm-text";
import { StatCard } from "@/components/features/dashboard/stat-card";
import { formatDate, formatDateTime } from "@/lib/constants";
import {
  CalendarClock,
  Download,
  FileText,
  FileWarning,
  FolderOpen,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  UploadCloud,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

type DocEmployee = {
  id: string;
  employeeNo: string;
  firstName: string;
  lastName: string;
  fullNameMy: string | null;
};

type DocumentRow = {
  id: string;
  title: string;
  category: string;
  fileUrl: string;
  fileType: string | null;
  fileSize: number | null;
  expiresAt: string | null;
  isDeleted?: boolean;
  createdAt: string;
  employee: DocEmployee | null;
};

type LiteEmployee = { id: string; name: string; employeeNo: string };

type DocForm = {
  title: string;
  category: string;
  employeeId: string; // "__none__" sentinel or id
  expiresAt: string; // "" = no expiry
};

type DeleteTarget = { id: string; title: string };

// ─── Constants & helpers ─────────────────────────────────────────────

const NONE = "__none__";
const ALL = "__all__";
const EXPIRING_SOON_DAYS = 30;

const DOC_CATEGORIES = ["CONTRACT", "ID", "CERTIFICATE", "POLICY", "OTHER"] as const;

const CATEGORY_KEY: Record<string, string> = {
  CONTRACT: "status.CONTRACT_DOC",
  ID: "status.ID_DOC",
  CERTIFICATE: "status.CERTIFICATE",
  POLICY: "status.POLICY",
  OTHER: "status.OTHER",
};

const EMPTY_FORM: DocForm = {
  title: "",
  category: "OTHER",
  employeeId: NONE,
  expiresAt: "",
};

type ExpiryState = "expired" | "soon" | "valid" | "none";

function expiryState(expiresAt: string | null): ExpiryState {
  if (!expiresAt) return "none";
  const d = new Date(expiresAt);
  if (Number.isNaN(d.getTime())) return "none";
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (d < today) return "expired";
  if (d.getTime() - today.getTime() <= EXPIRING_SOON_DAYS * 24 * 60 * 60 * 1000) return "soon";
  return "valid";
}

function humanSize(bytes: number | null): string {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ─── Small presentational helpers ────────────────────────────────────

function EmployeeCell({ employee }: { employee: DocEmployee | null }) {
  const { t, isMy, bi } = useT();
  if (!employee) {
    return <span className="text-sm text-muted-foreground">{t("documents.none")}</span>;
  }
  const enName = `${employee.firstName} ${employee.lastName}`.trim();
  return (
    <div>
      <div className="text-sm">
        {isMy && employee.fullNameMy ? <MmText>{employee.fullNameMy}</MmText> : bi(enName, null)}
      </div>
      <div className="text-xs text-muted-foreground">{employee.employeeNo}</div>
    </div>
  );
}

function ExpiryCell({ expiresAt }: { expiresAt: string | null }) {
  const { t } = useT();
  const state = expiryState(expiresAt);
  if (state === "none") {
    return (
      <Badge variant="outline" className="text-muted-foreground">
        {t("documents.noExpiry")}
      </Badge>
    );
  }
  if (state === "expired") {
    return (
      <div className="space-y-1">
        <Badge variant="destructive">{t("documents.expired")}</Badge>
        <div className="text-xs text-muted-foreground">{formatDate(expiresAt)}</div>
      </div>
    );
  }
  if (state === "soon") {
    return (
      <div className="space-y-1">
        <Badge variant="outline">{t("documents.expiringSoon")}</Badge>
        <div className="text-xs text-muted-foreground">{formatDate(expiresAt)}</div>
      </div>
    );
  }
  return <Badge variant="secondary">{formatDate(expiresAt)}</Badge>;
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

function EmptyState({ searchActive }: { searchActive: boolean }) {
  const { t } = useT();
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <FileText className="h-6 w-6 text-muted-foreground" />
      </div>
      <p className="text-sm font-medium">{t("documents.empty")}</p>
      {searchActive && <p className="text-sm text-muted-foreground">{t("common.noResults")}</p>}
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────

export function DocumentsClient({ canManage }: { canManage: boolean }) {
  const { toast } = useToast();
  const { t } = useT();

  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState(ALL);

  // Upload dialog
  const [uploadOpen, setUploadOpen] = useState(false);
  const [form, setForm] = useState<DocForm>(EMPTY_FORM);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Linked-employee picker data
  const [liteEmployees, setLiteEmployees] = useState<LiteEmployee[]>([]);

  // Edit dialog
  const [editing, setEditing] = useState<DocumentRow | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  function loadDocuments() {
    return fetch("/api/documents")
      .then((r) => r.json())
      .then((data: { documents?: DocumentRow[] }) => {
        if (Array.isArray(data.documents)) setDocuments(data.documents);
      })
      .catch(() => {
        toast({ title: t("common.error"), variant: "destructive" });
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadDocuments();
  }, []);

  function fetchLiteEmployees() {
    fetch("/api/employees-lite")
      .then((r) => r.json())
      .then((data: { employees?: LiteEmployee[] }) => {
        if (Array.isArray(data.employees)) setLiteEmployees(data.employees);
      })
      .catch(() => {});
  }

  function openUploadDialog() {
    setForm({ ...EMPTY_FORM });
    setFile(null);
    setUploadOpen(true);
    fetchLiteEmployees();
  }

  function openEditDialog(doc: DocumentRow) {
    setEditing(doc);
    setForm({
      title: doc.title,
      category: doc.category,
      employeeId: doc.employee?.id ?? NONE,
      expiresAt: doc.expiresAt ? doc.expiresAt.slice(0, 10) : "",
    });
    fetchLiteEmployees();
  }

  function closeDialogs() {
    setUploadOpen(false);
    setEditing(null);
    setForm({ ...EMPTY_FORM });
    setFile(null);
  }

  // ── Upload: POST /api/upload (FormData) → POST /api/documents (JSON) ──
  async function submitUpload() {
    if (!form.title.trim()) {
      toast({ title: t("documents.titleRequired"), variant: "destructive" });
      return;
    }
    if (!file) {
      toast({ title: t("documents.fileRequired"), variant: "destructive" });
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const upRes = await fetch("/api/upload", { method: "POST", body: fd });
      const upData: { url?: string; size?: number; type?: string; error?: string } = await upRes
        .json()
        .catch(() => ({}));
      if (!upRes.ok || !upData.url) {
        toast({
          title: t("documents.uploadFailed"),
          description: upData.error ?? undefined,
          variant: "destructive",
        });
        return;
      }

      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title.trim(),
          category: form.category,
          employeeId: form.employeeId === NONE ? null : form.employeeId,
          fileUrl: upData.url,
          fileType: upData.type ?? null,
          fileSize: typeof upData.size === "number" ? upData.size : null,
          expiresAt: form.expiresAt || null,
        }),
      });
      const data: { error?: string } = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: t("documents.uploadSuccess") });
      closeDialogs();
      loadDocuments();
    } catch {
      toast({ title: t("documents.uploadFailed"), variant: "destructive" });
    } finally {
      setUploading(false);
    }
  }

  // ── Edit ──
  async function submitEdit() {
    if (!editing) return;
    if (!form.title.trim()) {
      toast({ title: t("documents.titleRequired"), variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/documents/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title.trim(),
          category: form.category,
          employeeId: form.employeeId === NONE ? null : form.employeeId,
          expiresAt: form.expiresAt || null,
        }),
      });
      const data: { error?: string } = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: t("common.updated") });
      closeDialogs();
      loadDocuments();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  // ── Delete (soft) ──
  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/documents/${deleteTarget.id}`, { method: "DELETE" });
      const data: { error?: string } = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: t("common.deleted") });
      setDeleteTarget(null);
      loadDocuments();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  }

  // ── Derived data ──
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (categoryFilter !== ALL && d.category !== categoryFilter) return false;
      if (!q) return true;
      const emp = d.employee
        ? `${d.employee.firstName} ${d.employee.lastName} ${d.employee.employeeNo} ${d.employee.fullNameMy ?? ""}`
        : "";
      return `${d.title} ${emp}`.toLowerCase().includes(q);
    });
  }, [documents, search, categoryFilter]);

  const stats = useMemo(() => {
    let expiringSoon = 0;
    let expired = 0;
    const categories = new Set<string>();
    for (const d of documents) {
      categories.add(d.category);
      const s = expiryState(d.expiresAt);
      if (s === "soon") expiringSoon++;
      if (s === "expired") expired++;
    }
    return { expiringSoon, expired, categories: categories.size };
  }, [documents]);

  const actionBtn =
    "h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:text-foreground";
  const colCount = canManage ? 7 : 6;
  const editingEmployee = editing?.employee ?? null;

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            <T k="documents.title" />
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <T k="documents.subtitle" />
          </p>
        </div>
        {canManage && (
          <Button onClick={openUploadDialog} className="sm:ml-auto">
            <Plus className="mr-2 h-4 w-4" />
            <T k="documents.upload" />
          </Button>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard icon={FolderOpen} label={t("common.total")} value={String(documents.length)} />
        <StatCard
          icon={CalendarClock}
          label={t("documents.expiringSoon")}
          value={String(stats.expiringSoon)}
        />
        <StatCard
          icon={FileWarning}
          label={t("documents.expired")}
          value={String(stats.expired)}
        />
        <StatCard
          icon={Layers}
          label={t("documents.categories")}
          value={String(stats.categories)}
        />
      </div>

      {/* Table */}
      <Card className="glass-card border-0">
        <CardContent className="px-4 sm:px-6">
          <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("documents.searchPlaceholder")}
                aria-label={t("common.search")}
                className="pl-8"
              />
            </div>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-full sm:w-52" aria-label={t("common.category")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>
                  <T k="documents.allCategories" />
                </SelectItem>
                {DOC_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {t(CATEGORY_KEY[c])}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="overflow-x-auto pb-4">
            <Table className="min-w-[860px]">
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <T k="common.title" />
                  </TableHead>
                  <TableHead>
                    <T k="common.category" />
                  </TableHead>
                  <TableHead>
                    <T k="common.employee" />
                  </TableHead>
                  <TableHead>
                    <T k="documents.size" />
                  </TableHead>
                  <TableHead>
                    <T k="documents.uploadedAt" />
                  </TableHead>
                  <TableHead>
                    <T k="documents.expiryDate" />
                  </TableHead>
                  <TableHead className="text-right">
                    <T k="common.actions" />
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableSkeletonRows cols={colCount} />
                ) : filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={colCount}>
                      <EmptyState searchActive={search.trim().length > 0 || categoryFilter !== ALL} />
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((doc) => (
                    <TableRow key={doc.id}>
                      <TableCell className="max-w-[220px]">
                        <div className="truncate font-medium" title={doc.title}>
                          {doc.title}
                        </div>
                        {doc.fileType && (
                          <div className="text-xs text-muted-foreground">{doc.fileType}</div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{t(CATEGORY_KEY[doc.category] ?? "status.OTHER")}</Badge>
                      </TableCell>
                      <TableCell>
                        <EmployeeCell employee={doc.employee} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {humanSize(doc.fileSize)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {formatDateTime(doc.createdAt)}
                      </TableCell>
                      <TableCell>
                        <ExpiryCell expiresAt={doc.expiresAt} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button asChild variant="ghost" size="icon" className={actionBtn}>
                            <a
                              href={doc.fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`${t("documents.download")} ${doc.title}`}
                              title={t("documents.download")}
                            >
                              <Download className="h-4 w-4" />
                            </a>
                          </Button>
                          {canManage && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon"
                                className={actionBtn}
                                aria-label={`${t("common.edit")} ${doc.title}`}
                                title={t("common.edit")}
                                onClick={() => openEditDialog(doc)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className={actionBtn}
                                aria-label={`${t("common.delete")} ${doc.title}`}
                                title={t("common.delete")}
                                onClick={() => setDeleteTarget({ id: doc.id, title: doc.title })}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Upload dialog */}
      <Dialog open={uploadOpen} onOpenChange={(open) => (open ? setUploadOpen(true) : closeDialogs())}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <T k="documents.upload" />
            </DialogTitle>
            <DialogDescription>
              <T k="documents.subtitle" />
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="doc-title">
                <T k="common.title" /> *
              </Label>
              <Input
                id="doc-title"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Employment Contract — Aung Kyaw"
                disabled={uploading}
              />
            </div>
            <div className="space-y-1.5">
              <Label>
                <T k="common.category" />
              </Label>
              <Select
                value={form.category}
                onValueChange={(v) => setForm((f) => ({ ...f, category: v }))}
                disabled={uploading}
              >
                <SelectTrigger aria-label={t("common.category")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DOC_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {t(CATEGORY_KEY[c])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>
                <T k="documents.linkedEmployee" />
              </Label>
              <Select
                value={form.employeeId}
                onValueChange={(v) => setForm((f) => ({ ...f, employeeId: v }))}
                disabled={uploading}
              >
                <SelectTrigger aria-label={t("documents.linkedEmployee")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>
                    <T k="documents.none" />
                  </SelectItem>
                  {liteEmployees.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.employeeNo} · {e.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doc-expiry">
                <T k="documents.expiryDate" />
              </Label>
              <Input
                id="doc-expiry"
                type="date"
                value={form.expiresAt}
                onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))}
                disabled={uploading}
              />
            </div>
            <div className="space-y-1.5">
              <Label>
                <T k="documents.file" /> *
              </Label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                className="hidden"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                >
                  <UploadCloud className="mr-2 h-4 w-4" />
                  {file ? file.name : t("documents.chooseFile")}
                </Button>
                {file && <span className="text-xs text-muted-foreground">{humanSize(file.size)}</span>}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeDialogs} disabled={uploading}>
              <T k="common.cancel" />
            </Button>
            <Button onClick={submitUpload} disabled={uploading}>
              {uploading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  <T k="documents.uploading" />
                </>
              ) : (
                <>
                  <UploadCloud className="mr-2 h-4 w-4" />
                  <T k="documents.upload" />
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? undefined : closeDialogs())}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <T k="documents.editDoc" />
            </DialogTitle>
            <DialogDescription className="truncate">{editing?.title}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-doc-title">
                <T k="common.title" /> *
              </Label>
              <Input
                id="edit-doc-title"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                disabled={saving}
              />
            </div>
            <div className="space-y-1.5">
              <Label>
                <T k="common.category" />
              </Label>
              <Select
                value={form.category}
                onValueChange={(v) => setForm((f) => ({ ...f, category: v }))}
                disabled={saving}
              >
                <SelectTrigger aria-label={t("common.category")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DOC_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {t(CATEGORY_KEY[c])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>
                <T k="documents.linkedEmployee" />
              </Label>
              <Select
                value={form.employeeId}
                onValueChange={(v) => setForm((f) => ({ ...f, employeeId: v }))}
                disabled={saving}
              >
                <SelectTrigger aria-label={t("documents.linkedEmployee")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>
                    <T k="documents.none" />
                  </SelectItem>
                  {/* Keep the currently linked employee selectable even if not in the lite list */}
                  {editingEmployee && !liteEmployees.some((e) => e.id === editingEmployee.id) && (
                    <SelectItem value={editingEmployee.id}>
                      {editingEmployee.employeeNo} ·{" "}
                      {`${editingEmployee.firstName} ${editingEmployee.lastName}`.trim()}
                    </SelectItem>
                  )}
                  {liteEmployees.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.employeeNo} · {e.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-doc-expiry">
                <T k="documents.expiryDate" />
              </Label>
              <Input
                id="edit-doc-expiry"
                type="date"
                value={form.expiresAt}
                onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))}
                disabled={saving}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeDialogs} disabled={saving}>
              <T k="common.cancel" />
            </Button>
            <Button onClick={submitEdit} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              <T k="common.saveChanges" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => (open ? undefined : setDeleteTarget(null))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <T k="common.deleteConfirmTitle" />
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.title} — <T k="common.deleteConfirmDesc" />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>
              <T k="common.cancel" />
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
              disabled={deleting}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              <T k="common.delete" />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
