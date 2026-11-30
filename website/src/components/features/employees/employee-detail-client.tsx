"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  ArrowRightLeft,
  Award,
  BadgeDollarSign,
  Briefcase,
  Building2,
  CalendarDays,
  ChevronLeft,
  HeartPulse,
  History,
  Landmark,
  Layers,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Plus,
  ShieldCheck,
  ShieldX,
  User,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  EmployeeFormDialog,
  type EmployeeFormEmployee,
} from "@/components/features/employees/employee-form-dialog";
import { MmText } from "@/components/shared/mm-text";
import { T, useT } from "@/lib/i18n";
import { formatDate, formatMoney } from "@/lib/constants";
import { cn } from "@/lib/utils";

type EmploymentHistoryRow = {
  id: string;
  type: string;
  fromTitle: string | null;
  toTitle: string | null;
  fromDept: string | null;
  toDept: string | null;
  fromSalary: number | null;
  toSalary: number | null;
  effectiveDate: string | Date;
  note: string | null;
};

type EmployeeDetail = EmployeeFormEmployee & {
  department: { id: string; name: string } | null;
  position: { id: string; title: string } | null;
  manager: { id: string; firstName: string; lastName: string } | null;
  user: { id: string; email: string; role: string; isActive: boolean } | null;
  historyRecords: EmploymentHistoryRow[];
};

type DeptLite = { id: string; name: string };

const HISTORY_TYPES = [
  "PROMOTION",
  "TRANSFER",
  "SALARY_CHANGE",
  "POSITION_CHANGE",
] as const;

const HISTORY_TYPE_KEYS: Record<string, string> = {
  PROMOTION: "employees.promotion",
  TRANSFER: "employees.transfer",
  SALARY_CHANGE: "employees.salaryChange",
  POSITION_CHANGE: "employees.positionChange",
};

function historyTypeVariant(
  type: string
): "default" | "secondary" | "outline" {
  if (type === "PROMOTION") return "default";
  if (type === "SALARY_CHANGE") return "outline";
  return "secondary";
}

function historyIcon(type: string) {
  switch (type) {
    case "PROMOTION":
      return Award;
    case "TRANSFER":
      return ArrowRightLeft;
    case "SALARY_CHANGE":
      return BadgeDollarSign;
    default:
      return Layers;
  }
}

function statusVariant(status: string): "default" | "outline" | "destructive" | "success" {
  if (status === "ACTIVE") return "success";
  if (status === "DECEASED" || status === "SUSPENDED") return "destructive";
  return "outline";
}

function toDateInput(v: string | Date | null | undefined): string {
  if (!v) return "";
  const d = typeof v === "string" ? new Date(v) : v;
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function orDash(v: string | number | null | undefined): string {
  if (v == null || v === "") return "—";
  return String(v);
}

function initials(first: string, last: string) {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

function InfoRow({
  label,
  value,
  sub,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between gap-1 border-b border-border/40 py-2.5 last:border-0 sm:flex-row sm:items-center sm:gap-4">
      <span className="shrink-0 text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <div className="flex flex-col items-start text-sm font-medium text-foreground sm:items-end">
        <span>{value}</span>
        {sub ? <span className="text-xs text-muted-foreground">{sub}</span> : null}
      </div>
    </div>
  );
}

function Transition({
  from,
  to,
}: {
  from: string | null | undefined;
  to: string | null | undefined;
}) {
  if (!from && !to) return null;
  return (
    <span className="inline-flex items-center gap-1.5 font-medium">
      <span className="text-muted-foreground">
        <MmText>{from || "—"}</MmText>
      </span>
      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
      <span className="text-foreground">
        <MmText>{to || "—"}</MmText>
      </span>
    </span>
  );
}

function InfoCard({
  icon: Icon,
  title,
  badge,
  children,
}: {
  icon: LucideIcon;
  title: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="glass-card flex flex-col justify-between rounded-xl p-5 shadow-sm transition-all hover:shadow-md sm:p-6">
      <div>
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-border/40 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <h3 className="text-base font-semibold tracking-tight text-foreground">{title}</h3>
          </div>
          {badge}
        </div>
        <div className="space-y-0.5">{children}</div>
      </div>
    </div>
  );
}

// ── Add-history dialog content (state resets on each mount) ──
function HistoryDialogContent({
  employeeId,
  onClose,
  onSaved,
}: {
  employeeId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const { t, isMy } = useT();

  const [type, setType] = useState<string>("PROMOTION");
  const [effectiveDate, setEffectiveDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [fromTitle, setFromTitle] = useState("");
  const [toTitle, setToTitle] = useState("");
  const [fromDept, setFromDept] = useState("");
  const [toDept, setToDept] = useState("");
  const [fromSalary, setFromSalary] = useState<string>("");
  const [toSalary, setToSalary] = useState<string>("");
  const [note, setNote] = useState("");

  const [positions, setPositions] = useState<{ id: string; title: string }[]>([]);
  const [departments, setDepartments] = useState<DeptLite[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/positions")
      .then((r) => r.json())
      .then((d) => {
        if (d?.positions) setPositions(d.positions);
      })
      .catch(() => {});
    fetch("/api/org-structure")
      .then((r) => r.json())
      .then((d) => {
        if (d?.departments) setDepartments(d.departments);
      })
      .catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!effectiveDate) {
      toast({
        title: t("common.error"),
        description: "Effective date is required.",
        variant: "destructive",
      });
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        type,
        effectiveDate,
        fromTitle: fromTitle.trim() || null,
        toTitle: toTitle.trim() || null,
        fromDept: fromDept.trim() || null,
        toDept: toDept.trim() || null,
        fromSalary: fromSalary ? Number(fromSalary) : null,
        toSalary: toSalary ? Number(toSalary) : null,
        note: note.trim() || null,
      };
      const res = await fetch(`/api/employees/${employeeId}/history`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({
          title: t("common.error"),
          description: data.error ?? t("common.error"),
          variant: "destructive",
        });
        return;
      }
      toast({
        title: t("common.created"),
        description: "Employment history record added.",
      });
      onSaved();
      onClose();
    } catch {
      toast({
        title: t("common.error"),
        description: "Could not reach the server.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle><T k="employees.addHistory" /></DialogTitle>
        <DialogDescription>
          Record a promotion, transfer, salary adjustment or title update.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4 py-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="hist-type"><T k="common.type" /></Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger id="hist-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HISTORY_TYPES.map((tKey) => (
                  <SelectItem key={tKey} value={tKey} className={isMy ? "mm-text" : ""}>
                    {t(HISTORY_TYPE_KEYS[tKey] ?? tKey)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hist-date"><T k="common.date" /></Label>
            <Input
              id="hist-date"
              type="date"
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              required
            />
          </div>
        </div>

        {/* Title transition */}
        <div className="space-y-1.5">
          <Label><T k="common.position" /></Label>
          <div className="grid grid-cols-2 gap-3">
            <Input
              placeholder="From position"
              value={fromTitle}
              onChange={(e) => setFromTitle(e.target.value)}
              list="pos-options"
            />
            <Input
              placeholder="To position"
              value={toTitle}
              onChange={(e) => setToTitle(e.target.value)}
              list="pos-options"
            />
          </div>
          <datalist id="pos-options">
            {positions.map((p) => (
              <option key={p.id} value={p.title} />
            ))}
          </datalist>
        </div>

        {/* Department transition */}
        <div className="space-y-1.5">
          <Label><T k="common.department" /></Label>
          <div className="grid grid-cols-2 gap-3">
            <Input
              placeholder="From department"
              value={fromDept}
              onChange={(e) => setFromDept(e.target.value)}
              list="dept-options"
            />
            <Input
              placeholder="To department"
              value={toDept}
              onChange={(e) => setToDept(e.target.value)}
              list="dept-options"
            />
          </div>
          <datalist id="dept-options">
            {departments.map((d) => (
              <option key={d.id} value={d.name} />
            ))}
          </datalist>
        </div>

        {/* Salary transition */}
        <div className="space-y-1.5">
          <Label><T k="employees.baseSalary" /></Label>
          <div className="grid grid-cols-2 gap-3">
            <Input
              type="number"
              min={0}
              placeholder="Previous (MMK)"
              value={fromSalary}
              onChange={(e) => setFromSalary(e.target.value)}
            />
            <Input
              type="number"
              min={0}
              placeholder="New (MMK)"
              value={toSalary}
              onChange={(e) => setToSalary(e.target.value)}
            />
          </div>
        </div>

        {/* Note */}
        <div className="space-y-1.5">
          <Label htmlFor="hist-note"><T k="common.notes" /></Label>
          <Textarea
            id="hist-note"
            rows={2}
            placeholder="Reason, performance review reference, approval notes..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
          <T k="common.cancel" />
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> <T k="common.saving" />
            </>
          ) : (
            <T k="common.save" />
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}

// ── Main employee detail client ───────────────────────────────────────
export function EmployeeDetailClient({
  employee,
  canManage,
}: {
  employee: EmployeeDetail;
  canManage: boolean;
}) {
  const router = useRouter();
  const { t, bi, isMy } = useT();
  const [editOpen, setEditOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const fullName = `${employee.firstName} ${employee.lastName}`;

  const dotColor =
    employee.status === "ACTIVE"
      ? "bg-emerald-500"
      : employee.status === "PROBATION"
      ? "bg-amber-500"
      : employee.status === "SUSPENDED" || employee.status === "DECEASED"
      ? "bg-destructive"
      : "bg-muted-foreground";

  return (
    <div className="space-y-6">
      {/* Breadcrumb / Back Link */}
      <Link
        href="/dashboard/employees"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4" /> <T k="employees.title" />
      </Link>

      {/* ── Enhanced Header Card ── */}
      <div className="glass-card relative overflow-hidden rounded-2xl p-6 shadow-sm backdrop-blur sm:p-8">
        {/* Decorative background glow */}
        <div
          className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-primary/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-start">
          {/* Avatar with ring */}
          {employee.photoUrl ? (
            <img
              src={employee.photoUrl}
              alt={fullName}
              className="h-20 w-20 shrink-0 rounded-2xl border-2 border-background object-cover shadow-md sm:h-24 sm:w-24"
            />
          ) : (
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/20 via-primary/10 to-primary/5 text-2xl font-bold text-primary shadow-md sm:h-24 sm:w-24">
              {initials(employee.firstName, employee.lastName)}
            </div>
          )}

          {/* Details */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                <MmText>{bi(fullName, employee.fullNameMy)}</MmText>
              </h1>
              <Badge variant={statusVariant(employee.status)} className={cn("gap-1.5", isMy && "mm-text")}>
                <span className={cn("h-1.5 w-1.5 rounded-full", dotColor)} aria-hidden="true" />
                {t(`status.${employee.status}`)}
              </Badge>
              <span className="rounded-md border border-border/60 bg-muted/50 px-2.5 py-0.5 font-mono text-xs font-semibold text-foreground">
                {employee.employeeNo}
              </span>
            </div>

            {employee.fullNameMy ? (
              isMy ? (
                <span className="mt-1 block text-sm font-medium text-muted-foreground">
                  {fullName}
                </span>
              ) : (
                <MmText className="mt-1 block text-sm font-medium text-muted-foreground">
                  {employee.fullNameMy}
                </MmText>
              )
            ) : null}

            {/* Department & Position */}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <Briefcase className="h-4 w-4 text-primary" aria-hidden="true" />
                <MmText>{employee.position?.title ?? t("common.none")}</MmText>
              </div>
              <span>•</span>
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
                <MmText>{employee.department?.name ?? t("common.none")}</MmText>
              </div>
            </div>

            {/* Quick Meta Chips */}
            <div className="mt-5 flex flex-wrap gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur-xs">
                <Mail className="h-3.5 w-3.5 text-primary" /> {employee.email}
              </span>
              {employee.phone ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur-xs">
                  <Phone className="h-3.5 w-3.5 text-primary" /> {employee.phone}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur-xs">
                <CalendarDays className="h-3.5 w-3.5 text-primary" /> <T k="dashboard.joinDate" />:{" "}
                {formatDate(employee.joinDate)}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur-xs">
                <Briefcase className="h-3.5 w-3.5 text-primary" />{" "}
                <span className={isMy ? "mm-text" : ""}>
                  {t(`status.${employee.employmentType}`)}
                </span>
              </span>
              {employee.manager ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur-xs">
                  <UsersRound className="h-3.5 w-3.5 text-primary" /> Manager:{" "}
                  {employee.manager.firstName} {employee.manager.lastName}
                </span>
              ) : null}
            </div>
          </div>

          {/* Action button */}
          {canManage ? (
            <Button
              className="self-start shadow-sm sm:self-auto sm:ml-auto"
              onClick={() => setEditOpen(true)}
            >
              <Pencil className="mr-2 h-4 w-4" /> <T k="employees.edit" />
            </Button>
          ) : null}
        </div>
      </div>

      {/* ── Tabs Navigation & Cards ── */}
      <Tabs defaultValue="overview" className="space-y-6">
        <TabsList className="glass-card rounded-xl p-1 shadow-xs">
          <TabsTrigger value="overview" className="rounded-lg px-4 py-2 text-xs font-semibold sm:text-sm">
            <T k="employees.infoTab" />
          </TabsTrigger>
          <TabsTrigger value="history" className="rounded-lg px-4 py-2 text-xs font-semibold sm:text-sm">
            <T k="employees.historyTab" />
            {employee.historyRecords.length > 0 ? (
              <span className="ml-1.5 rounded-full bg-primary/10 px-1.5 py-0.2 text-xs text-primary">
                {employee.historyRecords.length}
              </span>
            ) : null}
          </TabsTrigger>
        </TabsList>

        {/* Overview Tab Content */}
        <TabsContent value="overview" className="grid gap-6 md:grid-cols-2">
          {/* Personal Information */}
          <InfoCard icon={User} title={t("employees.sectionPersonal")}>
            <InfoRow
              label={t("employees.fullName")}
              value={<MmText>{bi(fullName, employee.fullNameMy)}</MmText>}
            />
            <InfoRow
              label={t("employees.nameMy")}
              value={
                employee.fullNameMy ? (
                  <MmText>{employee.fullNameMy}</MmText>
                ) : (
                  "—"
                )
              }
            />
            <InfoRow label={t("employees.dob")} value={formatDate(employee.dateOfBirth)} />
            <InfoRow
              label={t("employees.gender")}
              value={
                employee.gender ? (
                  <span className={isMy ? "mm-text" : ""}>
                    {t(`status.${employee.gender}`)}
                  </span>
                ) : (
                  "—"
                )
              }
            />
            <InfoRow
              label={t("employees.maritalStatus")}
              value={
                employee.maritalStatus ? (
                  <span className={isMy ? "mm-text" : ""}>
                    {t(`status.${employee.maritalStatus}`)}
                  </span>
                ) : (
                  "—"
                )
              }
            />
            <InfoRow label={t("employees.nationality")} value={orDash(employee.nationality)} />
            <InfoRow label={t("employees.nrc")} value={orDash(employee.nrcNo)} />
            <InfoRow label={t("common.address")} value={<MmText>{orDash(employee.address)}</MmText>} />
          </InfoCard>

          {/* Employment Information */}
          <InfoCard icon={Briefcase} title={t("employees.sectionEmployment")}>
            <InfoRow
              label={t("employees.employeeNo")}
              value={
                <span className="rounded-md bg-muted/60 px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
                  {employee.employeeNo}
                </span>
              }
            />
            <InfoRow label={t("employees.joinDate")} value={formatDate(employee.joinDate)} />
            <InfoRow
              label={t("common.status")}
              value={
                <Badge variant={statusVariant(employee.status)} className={cn("gap-1.5", isMy && "mm-text")}>
                  <span className={cn("h-1.5 w-1.5 rounded-full", dotColor)} aria-hidden="true" />
                  {t(`status.${employee.status}`)}
                </Badge>
              }
            />
            <InfoRow
              label={t("employees.employmentType")}
              value={
                <span className={isMy ? "mm-text" : ""}>
                  {t(`status.${employee.employmentType}`)}
                </span>
              }
            />
            <InfoRow
              label={t("common.department")}
              value={<MmText>{orDash(employee.department?.name)}</MmText>}
            />
            <InfoRow
              label={t("common.position")}
              value={<MmText>{orDash(employee.position?.title)}</MmText>}
            />
            <InfoRow
              label={t("common.manager")}
              value={
                employee.manager
                  ? `${employee.manager.firstName} ${employee.manager.lastName}`
                  : "—"
              }
            />
            <InfoRow
              label={t("employees.baseSalary")}
              value={
                <span className="font-bold tabular-nums text-foreground">
                  {formatMoney(employee.baseSalary)}
                </span>
              }
            />
            {employee.user ? (
              <InfoRow
                label="System Account"
                value={
                  <span className="inline-flex items-center gap-2">
                    <span className="font-mono text-xs">{employee.user.email}</span>
                    <Badge variant="outline" className={isMy ? "mm-text text-xs" : "text-xs"}>
                      {t(`status.${employee.user.role}`)}
                    </Badge>
                    {employee.user.isActive ? (
                      <ShieldCheck className="h-4 w-4 text-emerald-600" aria-label={t("common.active")} />
                    ) : (
                      <ShieldX className="h-4 w-4 text-destructive" aria-label={t("common.inactive")} />
                    )}
                  </span>
                }
              />
            ) : null}
          </InfoCard>

          {/* Bank Details */}
          <InfoCard icon={Landmark} title="Bank Details">
            <InfoRow label={t("employees.bankName")} value={orDash(employee.bankName)} />
            <InfoRow
              label={t("employees.bankAccount")}
              value={
                employee.bankAccountNo ? (
                  <span className="font-mono font-medium">{employee.bankAccountNo}</span>
                ) : (
                  "—"
                )
              }
            />
          </InfoCard>

          {/* Emergency Contact */}
          <InfoCard icon={HeartPulse} title={t("employees.emergencyContact")}>
            <InfoRow label="Contact Person" value={orDash(employee.emergencyContact)} />
            <InfoRow
              label={t("common.phone")}
              value={
                employee.emergencyPhone ? (
                  <span className="font-mono font-medium">{employee.emergencyPhone}</span>
                ) : (
                  "—"
                )
              }
            />
          </InfoCard>
        </TabsContent>

        {/* ── Employment History Tab ── */}
        <TabsContent value="history">
          <div className="glass-card space-y-6 rounded-xl p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-border/40 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <History className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-base font-semibold tracking-tight text-foreground">
                    <T k="employees.historyTab" />
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Timeline of promotions, department transfers, and salary revisions.
                  </p>
                </div>
              </div>
              {canManage ? (
                <Button size="sm" onClick={() => setHistoryOpen(true)} className="shadow-xs">
                  <Plus className="mr-1.5 h-4 w-4" /> <T k="employees.addHistory" />
                </Button>
              ) : null}
            </div>

            {employee.historyRecords.length === 0 ? (
              <div className="py-14 text-center">
                <History className="mx-auto h-10 w-10 text-muted-foreground/35" />
                <p className="mt-3 text-sm font-semibold text-foreground">
                  No employment history records yet
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Promotions, department transfers, and salary adjustments will appear in this timeline.
                </p>
                {canManage ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4 shadow-xs"
                    onClick={() => setHistoryOpen(true)}
                  >
                    <Plus className="mr-1.5 h-3.5 w-3.5" /> <T k="employees.addHistory" />
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="relative space-y-4 pl-4 sm:pl-6 before:absolute before:left-2 before:top-3 before:bottom-3 before:w-0.5 before:bg-border/60">
                {employee.historyRecords.map((h) => {
                  const EventIcon = historyIcon(h.type);
                  return (
                    <div
                      key={h.id}
                      className="relative pl-6 transition-all duration-200"
                    >
                      {/* Timeline dot */}
                      <span className="absolute -left-[23px] top-3 flex h-6 w-6 items-center justify-center rounded-full border border-background bg-primary text-primary-foreground shadow-sm">
                        <EventIcon className="h-3 w-3" aria-hidden="true" />
                      </span>

                      {/* Event Card */}
                      <div className="glass-card rounded-xl p-4 shadow-xs transition-shadow hover:shadow-sm sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2.5">
                          <Badge
                            variant={historyTypeVariant(h.type)}
                            className={cn("gap-1 text-xs font-semibold", isMy && "mm-text")}
                          >
                            <EventIcon className="h-3 w-3" />
                            {t(HISTORY_TYPE_KEYS[h.type] ?? h.type)}
                          </Badge>
                          <span className="text-xs font-medium text-muted-foreground">
                            Effective {formatDate(h.effectiveDate)}
                          </span>
                        </div>

                        <div className="mt-3 space-y-2 text-sm">
                          {h.fromTitle || h.toTitle ? (
                            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                              <span className="font-medium text-muted-foreground">{t("common.title")}:</span>
                              <Transition from={h.fromTitle} to={h.toTitle} />
                            </div>
                          ) : null}
                          {h.fromDept || h.toDept ? (
                            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                              <span className="font-medium text-muted-foreground">{t("common.department")}:</span>
                              <Transition from={h.fromDept} to={h.toDept} />
                            </div>
                          ) : null}
                          {h.fromSalary != null || h.toSalary != null ? (
                            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                              <span className="font-medium text-muted-foreground">{t("common.salary")}:</span>
                              <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                                <span className="text-muted-foreground">
                                  {formatMoney(h.fromSalary)}
                                </span>
                                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                                <span className="font-bold text-foreground">
                                  {formatMoney(h.toSalary)}
                                </span>
                              </span>
                            </div>
                          ) : null}
                          {h.note ? (
                            <div className="mt-2 rounded-lg bg-muted/40 p-2.5 text-xs text-muted-foreground">
                              <span className="font-medium text-foreground">Note: </span>
                              <MmText>{h.note}</MmText>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* Edit dialog */}
      <EmployeeFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        employee={employee}
        currentEmployeeId={null}
        onSaved={() => router.refresh()}
      />

      {/* Add history dialog */}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="sm:max-w-lg">
          <HistoryDialogContent
            employeeId={employee.id}
            onClose={() => setHistoryOpen(false)}
            onSaved={() => router.refresh()}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
