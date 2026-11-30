"use client";

// Users — superadmin-only page.
// Manage user accounts: create (with password + role + employee link),
// edit profile/role/active/password, per-user module overrides, delete.
// Role-level permissions live on the Roles & Permissions page.

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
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
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { T, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  DEFAULT_ROLE_MODULES,
  MODULE_I18N_KEYS,
  MODULE_KEYS,
  emptyModulePermissions,
  type CustomPermissions,
  type ModuleKey,
  type ModulePermissions,
  type RoleMatrix,
} from "@/lib/permissions";
import {
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Users as UsersIcon,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

type UserRow = {
  id: string;
  email: string;
  name: string;
  nameMy: string | null;
  role: string;
  roleName?: string;
  permissions: CustomPermissions | null;
  hasCustomPermissions: boolean;
  isActive: boolean;
  lastLoginAt: string | null;
  employee: {
    id: string;
    employeeNo: string;
    firstName: string;
    lastName: string;
    department: { id: string; name: string; companyId: string } | null;
  } | null;
};

type RoleOption = {
  key: string;
  name: string;
  nameMy: string | null;
  isSystem: boolean;
};

type EmployeeOption = {
  id: string;
  name: string;
  employeeNo: string;
};

// ─── Small helpers ───────────────────────────────────────────────────

function effectivePerms(
  role: string,
  key: ModuleKey,
  overrides: CustomPermissions | null,
  roleMatrices: Record<string, RoleMatrix>
): ModulePermissions {
  const o = overrides?.[key];
  if (o) {
    return {
      view: Boolean(o.view),
      create: Boolean(o.create),
      update: Boolean(o.update),
      delete: Boolean(o.delete),
    };
  }
  return roleMatrices[role]?.[key] ?? DEFAULT_ROLE_MODULES[role]?.[key] ?? emptyModulePermissions();
}

function TableSkeletonRows({ cols, rows = 6 }: { cols: number; rows?: number }) {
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

function EmptyState({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <UsersIcon className="h-6 w-6 text-muted-foreground" />
      </div>
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────

export function UsersClient({ currentUserId }: { currentUserId: string }) {
  const { t, bi, isMy } = useT();
  const { toast } = useToast();
  const router = useRouter();

  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [roleMatrices, setRoleMatrices] = useState<Record<string, RoleMatrix>>({});
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // Add dialog
  const [adding, setAdding] = useState(false);
  const [addForm, setAddForm] = useState({
    name: "",
    nameMy: "",
    email: "",
    password: "",
    role: "EMPLOYEE",
    employeeId: "",
  });
  const [addingBusy, setAddingBusy] = useState(false);

  // Edit dialog
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    nameMy: "",
    email: "",
    role: "EMPLOYEE",
    isActive: true,
    newPassword: "",
    employeeId: "",
  });
  const [overrides, setOverrides] = useState<CustomPermissions>({});
  const [saving, setSaving] = useState(false);

  // Delete confirm
  const [deleting, setDeleting] = useState<UserRow | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/users").then((r) => r.json()),
      fetch("/api/roles").then((r) => r.json()),
      fetch("/api/employees-lite").then((r) => r.json()),
    ])
      .then(([usersData, rolesData, employeesData]) => {
        if (cancelled) return;
        if (Array.isArray(usersData.users)) setUsers(usersData.users);
        if (Array.isArray(rolesData.roles)) {
          setRoles(
            rolesData.roles.map((r: { key: string; name: string; nameMy: string | null; isSystem: boolean }) => ({
              key: r.key,
              name: r.name,
              nameMy: r.nameMy,
              isSystem: r.isSystem,
            }))
          );
          const matrices: Record<string, RoleMatrix> = {};
          for (const r of rolesData.roles as Array<{ key: string; permissions: RoleMatrix }>) {
            matrices[r.key] = r.permissions;
          }
          setRoleMatrices(matrices);
        }
        if (Array.isArray(employeesData.employees)) setEmployees(employeesData.employees);
      })
      .catch(() => {
        if (!cancelled) toast({ title: "Failed to load users", variant: "destructive" });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [toast]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      `${u.name} ${u.nameMy ?? ""} ${u.email} ${u.role} ${u.roleName ?? ""} ${u.employee?.employeeNo ?? ""} ${u.employee?.department?.name ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [users, search]);

  const customCount = users.filter((u) => u.hasCustomPermissions).length;
  const activeCount = users.filter((u) => u.isActive).length;

  function roleLabel(key: string): string {
    const r = roles.find((x) => x.key === key);
    return r ? bi(r.name, r.nameMy) : key;
  }

  // ── Add ──
  function openAdd() {
    setAddForm({ name: "", nameMy: "", email: "", password: "", role: "EMPLOYEE", employeeId: "" });
    setAdding(true);
  }

  async function createUser() {
    if (!addForm.name.trim() || !addForm.email.trim() || addForm.password.length < 6) {
      toast({ title: t("users.invalidAdd"), variant: "destructive" });
      return;
    }
    setAddingBusy(true);
    try {
      const payload: Record<string, unknown> = {
        email: addForm.email.trim(),
        password: addForm.password,
        name: addForm.name.trim(),
        nameMy: addForm.nameMy.trim() || null,
        role: addForm.role,
      };
      if (addForm.employeeId) payload.employeeId = addForm.employeeId;
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { user?: UserRow; error?: string };
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "Please try again.", variant: "destructive" });
        return;
      }
      toast({ title: t("users.createdTitle"), description: data.user?.email });
      if (data.user) setUsers((prev) => [...prev, data.user as UserRow]);
      setAdding(false);
      router.refresh();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setAddingBusy(false);
    }
  }

  // ── Edit ──
  function openEdit(user: UserRow) {
    setEditing(user);
    setEditForm({
      name: user.name,
      nameMy: user.nameMy ?? "",
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      newPassword: "",
      employeeId: user.employee?.id ?? "",
    });
    setOverrides(user.permissions ?? {});
  }

  function setOverride(key: ModuleKey, perms: ModulePermissions) {
    setOverrides((prev) => ({ ...prev, [key]: perms }));
  }

  function clearOverride(key: ModuleKey) {
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function resetToRoleDefaults() {
    setOverrides({});
  }

  async function save() {
    if (!editing) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: editForm.name.trim(),
        nameMy: editForm.nameMy.trim() || null,
        email: editForm.email.trim(),
        role: editForm.role,
        isActive: editForm.isActive,
        permissions: Object.keys(overrides).length > 0 ? overrides : null,
        employeeId: editForm.employeeId || null,
      };
      if (editForm.newPassword) payload.newPassword = editForm.newPassword;
      const res = await fetch(`/api/users/${editing.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { user?: UserRow; error?: string };
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "Please try again.", variant: "destructive" });
        return;
      }
      toast({ title: t("users.savedTitle"), description: bi(editing.name, editing.nameMy) });
      if (data.user) {
        setUsers((prev) => prev.map((u) => (u.id === data.user!.id ? (data.user as UserRow) : u)));
      }
      setEditing(null);
      router.refresh(); // re-render shell so nav changes apply if the current session was targeted
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  // ── Delete ──
  async function confirmDelete() {
    if (!deleting) return;
    setDeletingBusy(true);
    try {
      const res = await fetch(`/api/users/${deleting.id}`, { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "Please try again.", variant: "destructive" });
        return;
      }
      toast({ title: t("users.deletedTitle"), description: bi(deleting.name, deleting.nameMy) });
      setUsers((prev) => prev.filter((u) => u.id !== deleting.id));
      setDeleting(null);
      router.refresh();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeletingBusy(false);
    }
  }

  const actionBtn =
    "h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:text-foreground";

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            <T k="users.title" />
          </h1>
          <p className="text-sm text-muted-foreground">
            <T k="users.subtitle" />
          </p>
        </div>
        <Button onClick={openAdd} className="gap-2 self-start sm:self-auto">
          <Plus className="h-4 w-4" aria-hidden />
          <T k="users.add" />
        </Button>
      </div>

      {/* Users table */}
      <div className="glass-card space-y-4 rounded-xl p-4 sm:p-6">
        <div className="relative w-full sm:max-w-xs">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>

        <div className="max-h-[36rem] overflow-auto rounded-lg border">
          <Table className="min-w-[860px]">
            <TableHeader className="sticky top-0 z-10 bg-card">
              <TableRow>
                <TableHead><T k="users.colUser" /></TableHead>
                <TableHead><T k="users.colRole" /></TableHead>
                <TableHead><T k="users.colDepartment" /></TableHead>
                <TableHead><T k="users.colPermissions" /></TableHead>
                <TableHead><T k="users.colStatus" /></TableHead>
                <TableHead><T k="users.colLastLogin" /></TableHead>
                <TableHead className="text-right"><T k="common.actions" /></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableSkeletonRows cols={7} />
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7}>
                    <EmptyState
                      title={search ? t("common.noResults") : t("users.noneTitle")}
                      hint={search ? t("common.searchHint") : t("users.noneHint")}
                    />
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((u) => (
                  <TableRow key={u.id} className={cn(!u.isActive && "opacity-60")}>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="bg-primary text-xs font-semibold text-white">
                            {u.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className={cn("truncate font-medium", isMy && u.nameMy && "mm-text")}>
                            {bi(u.name, u.nameMy)}
                          </div>
                          <div className="truncate text-xs text-muted-foreground">{u.email}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={cn("whitespace-nowrap", isMy && "mm-text")}>
                        {u.roleName ?? roleLabel(u.role)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {u.employee ? (
                        <div>
                          <div className={cn("text-sm", isMy && "mm-text")}>
                            {u.employee.department?.name ?? "—"}
                          </div>
                          <div className="text-xs text-muted-foreground">{u.employee.employeeNo}</div>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          <T k="users.noEmployee" />
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {u.hasCustomPermissions ? (
                        <Badge className="gap-1 bg-primary/10 text-primary">
                          <ShieldCheck className="h-3 w-3" aria-hidden />
                          <T k="users.custom" />
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground">
                          <T k="users.byRole" />
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {u.isActive ? (
                        <Badge>
                          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-primary-foreground/80" />
                          <T k="common.active" />
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="gap-1 text-muted-foreground">
                          <ShieldOff className="h-3 w-3" aria-hidden />
                          <T k="common.inactive" />
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {u.lastLoginAt
                        ? new Date(u.lastLoginAt).toLocaleString("en-GB", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : t("users.neverLoggedIn")}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className={actionBtn}
                          aria-label={`${t("users.editTitle")}: ${u.name}`}
                          title={t("users.editTitle")}
                          onClick={() => openEdit(u)}
                          disabled={u.id === currentUserId}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className={cn(actionBtn, "hover:text-destructive focus-visible:text-destructive")}
                          aria-label={`${t("users.deleteTitle")}: ${u.name}`}
                          title={u.id === currentUserId ? t("users.selfDeleteHint") : t("users.deleteTitle")}
                          disabled={u.id === currentUserId}
                          onClick={() => setDeleting(u)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        <p className="text-xs text-muted-foreground">
          {t("users.countSummary")
            .replace("{custom}", String(customCount))
            .replace("{total}", String(users.length))}{" "}
          · {t("users.activeSummary").replace("{active}", String(activeCount))}
        </p>
      </div>

      {/* ── Add user dialog ── */}
      <Dialog open={adding} onOpenChange={(open) => !open && setAdding(false)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle><T k="users.addTitle" /></DialogTitle>
            <DialogDescription><T k="users.addDesc" /></DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-1">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="new-user-name"><T k="users.nameLabel" /></Label>
                <Input
                  id="new-user-name"
                  value={addForm.name}
                  onChange={(e) => setAddForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder={t("users.namePlaceholder")}
                  maxLength={80}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-user-name-my"><T k="users.nameMyLabel" /></Label>
                <Input
                  id="new-user-name-my"
                  value={addForm.nameMy}
                  onChange={(e) => setAddForm((p) => ({ ...p, nameMy: e.target.value }))}
                  placeholder={t("users.nameMyPlaceholder")}
                  maxLength={80}
                  className="mm-text"
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="new-user-email"><T k="users.emailLabel" /></Label>
                <Input
                  id="new-user-email"
                  type="email"
                  value={addForm.email}
                  onChange={(e) => setAddForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="name@company.com"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-user-password"><T k="users.passwordLabel" /></Label>
                <Input
                  id="new-user-password"
                  type="password"
                  value={addForm.password}
                  onChange={(e) => setAddForm((p) => ({ ...p, password: e.target.value }))}
                  placeholder={t("users.passwordPlaceholder")}
                />
                <p className="text-xs text-muted-foreground"><T k="users.passwordHint" /></p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label><T k="users.roleLabel" /></Label>
                <Select value={addForm.role} onValueChange={(v) => setAddForm((p) => ({ ...p, role: v }))}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {roles.map((r) => (
                      <SelectItem key={r.key} value={r.key}>
                        {bi(r.name, r.nameMy)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label><T k="users.employeeLinkLabel" /></Label>
                <Select
                  value={addForm.employeeId || "none"}
                  onValueChange={(v) => setAddForm((p) => ({ ...p, employeeId: v === "none" ? "" : v }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={t("users.employeeLinkPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("users.employeeLinkNone")}</SelectItem>
                    {employees.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.employeeNo} · {e.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAdding(false)} disabled={addingBusy}>
              {t("common.cancel")}
            </Button>
            <Button onClick={createUser} disabled={addingBusy}>
              {addingBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <T k="users.createAction" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Edit user dialog ── */}
      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              <T k="users.editTitle" />
              {editing ? (
                <span className={cn("ml-2 text-sm font-normal text-muted-foreground", isMy && editing.nameMy && "mm-text")}>
                  — {bi(editing.name, editing.nameMy)}
                </span>
              ) : null}
            </DialogTitle>
            <DialogDescription><T k="users.editDesc" /></DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-1">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-user-name"><T k="users.nameLabel" /></Label>
                <Input
                  id="edit-user-name"
                  value={editForm.name}
                  onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                  maxLength={80}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-user-name-my"><T k="users.nameMyLabel" /></Label>
                <Input
                  id="edit-user-name-my"
                  value={editForm.nameMy}
                  onChange={(e) => setEditForm((p) => ({ ...p, nameMy: e.target.value }))}
                  maxLength={80}
                  className="mm-text"
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-user-email"><T k="users.emailLabel" /></Label>
                <Input
                  id="edit-user-email"
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label><T k="users.roleLabel" /></Label>
                <Select value={editForm.role} onValueChange={(v) => setEditForm((p) => ({ ...p, role: v }))}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {roles.map((r) => (
                      <SelectItem key={r.key} value={r.key}>
                        {bi(r.name, r.nameMy)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-user-password"><T k="users.newPasswordLabel" /></Label>
                <Input
                  id="edit-user-password"
                  type="password"
                  value={editForm.newPassword}
                  onChange={(e) => setEditForm((p) => ({ ...p, newPassword: e.target.value }))}
                  placeholder={t("users.newPasswordPlaceholder")}
                />
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <KeyRound className="h-3 w-3" aria-hidden />
                  <T k="users.newPasswordHint" />
                </p>
              </div>
              <div className="space-y-1.5">
                <Label><T k="users.employeeLinkLabel" /></Label>
                <Select
                  value={editForm.employeeId || "none"}
                  onValueChange={(v) => setEditForm((p) => ({ ...p, employeeId: v === "none" ? "" : v }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={t("users.employeeLinkPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("users.employeeLinkNone")}</SelectItem>
                    {employees.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.employeeNo} · {e.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <Label htmlFor="user-active" className="cursor-pointer">
                  <T k="users.activeToggle" />
                </Label>
                <p className="text-xs text-muted-foreground">
                  <T k="users.activeToggleHint" />
                </p>
              </div>
              <Switch id="user-active" checked={editForm.isActive} onCheckedChange={(v) => setEditForm((p) => ({ ...p, isActive: v }))} />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>
                  <T k="users.permissionLabel" />
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                  onClick={resetToRoleDefaults}
                  disabled={Object.keys(overrides).length === 0}
                >
                  <RotateCcw className="h-3 w-3" aria-hidden />
                  <T k="users.resetToRole" />
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                <T k="users.inheritHint" />
              </p>

              <div className="max-h-84 space-y-1.5 overflow-y-auto rounded-lg border p-2 bg-muted/10">
                {MODULE_KEYS.map((key) => {
                  const perm = effectivePerms(editForm.role, key, overrides, roleMatrices);
                  const isNoAccess = !perm.view && !perm.create && !perm.update && !perm.delete;
                  const overridden = overrides[key] !== undefined;

                  return (
                    <div
                      key={key}
                      className={cn(
                        "flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-md border border-border/40 bg-card/60 px-3 py-2 transition-colors hover:bg-accent/20",
                        overridden && "border-primary/40 bg-accent/30"
                      )}
                    >
                      <span className="min-w-0 truncate text-sm font-medium">
                        {t(MODULE_I18N_KEYS[key])}
                        {overridden && (
                          <span
                            className="ml-1.5 inline-flex h-1.5 w-1.5 rounded-full bg-primary align-middle"
                            aria-label={t("users.custom")}
                          />
                        )}
                      </span>

                      <div className="flex flex-wrap items-center gap-1 shrink-0">
                        {/* No Access */}
                        <button
                          type="button"
                          aria-pressed={isNoAccess}
                          onClick={() => setOverride(key, emptyModulePermissions())}
                          className={cn(
                            "rounded-md px-2 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            isNoAccess
                              ? "bg-destructive/15 text-destructive border border-destructive/30 font-semibold shadow-xs"
                              : "text-muted-foreground hover:bg-accent hover:text-foreground"
                          )}
                        >
                          {t("roles.levelNone")}
                        </button>

                        {/* View */}
                        <button
                          type="button"
                          aria-pressed={perm.view}
                          onClick={() => {
                            if (perm.view) {
                              setOverride(key, emptyModulePermissions());
                            } else {
                              setOverride(key, { ...perm, view: true });
                            }
                          }}
                          className={cn(
                            "rounded-md px-2 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            perm.view
                              ? "bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/40 font-semibold shadow-xs"
                              : "text-muted-foreground hover:bg-accent hover:text-foreground"
                          )}
                        >
                          {t("roles.levelView")}
                        </button>

                        {/* Create */}
                        <button
                          type="button"
                          aria-pressed={perm.create}
                          onClick={() => {
                            const next = !perm.create;
                            setOverride(key, { ...perm, create: next, view: next ? true : perm.view });
                          }}
                          className={cn(
                            "rounded-md px-2 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            perm.create
                              ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 font-semibold shadow-xs"
                              : "text-muted-foreground hover:bg-accent hover:text-foreground"
                          )}
                        >
                          {t("roles.levelCreate")}
                        </button>

                        {/* Update */}
                        <button
                          type="button"
                          aria-pressed={perm.update}
                          onClick={() => {
                            const next = !perm.update;
                            setOverride(key, { ...perm, update: next, view: next ? true : perm.view });
                          }}
                          className={cn(
                            "rounded-md px-2 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            perm.update
                              ? "bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 font-semibold shadow-xs"
                              : "text-muted-foreground hover:bg-accent hover:text-foreground"
                          )}
                        >
                          {t("roles.levelUpdate")}
                        </button>

                        {/* Delete */}
                        <button
                          type="button"
                          aria-pressed={perm.delete}
                          onClick={() => {
                            const next = !perm.delete;
                            setOverride(key, { ...perm, delete: next, view: next ? true : perm.view });
                          }}
                          className={cn(
                            "rounded-md px-2 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            perm.delete
                              ? "bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/40 font-semibold shadow-xs"
                              : "text-muted-foreground hover:bg-accent hover:text-foreground"
                          )}
                        >
                          {t("roles.levelDelete")}
                        </button>

                        {overridden && (
                          <button
                            type="button"
                            onClick={() => clearOverride(key)}
                            aria-label={`${t("users.resetToRole")}: ${t(MODULE_I18N_KEYS[key])}`}
                            title={t("users.resetToRole")}
                            className="ml-1 flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                          >
                            <RotateCcw className="h-3 w-3" aria-hidden />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={saving}>
              {t("common.cancel")}
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {t("common.saveChanges")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete confirm ── */}
      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle><T k="users.deleteTitle" /></AlertDialogTitle>
            <AlertDialogDescription>
              {deleting
                ? t("users.deleteDesc").replace("{name}", bi(deleting.name, deleting.nameMy)).replace("{email}", deleting.email)
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingBusy}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
              disabled={deletingBusy}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <T k="common.delete" />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
