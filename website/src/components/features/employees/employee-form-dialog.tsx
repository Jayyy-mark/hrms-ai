"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { ImageUploadField } from "@/components/shared/image-upload-field";
import { MmText } from "@/components/shared/mm-text";
import { useToast } from "@/hooks/use-toast";
import { useT } from "@/lib/i18n";
import {
  EMPLOYEE_STATUSES,
  EMPLOYMENT_TYPES,
  GENDERS,
  MARITAL_STATUSES,
} from "@/lib/constants";

export type EmployeeFormEmployee = {
  id: string;
  employeeNo: string;
  firstName: string;
  lastName: string;
  fullNameMy?: string | null;
  email: string;
  phone?: string | null;
  dateOfBirth?: string | Date | null;
  gender?: string | null;
  maritalStatus?: string | null;
  nationality?: string | null;
  nrcNo?: string | null;
  address?: string | null;
  photoUrl?: string | null;
  joinDate: string | Date;
  status: string;
  employmentType: string;
  baseSalary: number;
  departmentId?: string | null;
  positionId?: string | null;
  managerId?: string | null;
  bankName?: string | null;
  bankAccountNo?: string | null;
  emergencyContact?: string | null;
  emergencyPhone?: string | null;
};

type DeptLite = { id: string; name: string };
type PosLite = { id: string; title: string; departmentId: string | null };
type ManagerLite = {
  id: string;
  employeeNo: string;
  firstName: string;
  lastName: string;
};

const NONE = "__none__";

function toDateInput(v: string | Date | null | undefined): string {
  if (!v) return "";
  const d = typeof v === "string" ? new Date(v) : v;
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

const formSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(100),
  lastName: z.string().trim().min(1, "Last name is required").max(100),
  fullNameMy: z.string().max(200),
  email: z.email("A valid email address is required").max(200),
  phone: z.string().max(50),
  dateOfBirth: z.string(),
  gender: z.string(),
  maritalStatus: z.string(),
  nationality: z.string().max(100),
  nrcNo: z.string().max(100),
  address: z.string().max(2000),
  photoUrl: z.string().max(1000),
  joinDate: z.string().min(1, "Join date is required"),
  employmentType: z.string().min(1, "Employment type is required"),
  status: z.string().min(1, "Status is required"),
  departmentId: z.string(),
  positionId: z.string(),
  managerId: z.string(),
  baseSalary: z
    .string()
    .refine(
      (v) => v === "" || /^\d{1,15}$/.test(v),
      "Salary must be a non-negative whole number (kyat)"
    ),
  bankName: z.string().max(200),
  bankAccountNo: z.string().max(100),
  emergencyContact: z.string().max(200),
  emergencyPhone: z.string().max(50),
});

type FormValues = z.infer<typeof formSchema>;

function buildDefaults(employee: EmployeeFormEmployee | null): FormValues {
  return {
    firstName: employee?.firstName ?? "",
    lastName: employee?.lastName ?? "",
    fullNameMy: employee?.fullNameMy ?? "",
    email: employee?.email ?? "",
    phone: employee?.phone ?? "",
    dateOfBirth: toDateInput(employee?.dateOfBirth),
    gender: employee?.gender ?? "",
    maritalStatus: employee?.maritalStatus ?? "",
    nationality: employee?.nationality ?? "Myanmar",
    nrcNo: employee?.nrcNo ?? "",
    address: employee?.address ?? "",
    photoUrl: employee?.photoUrl ?? "",
    joinDate: toDateInput(employee?.joinDate),
    employmentType: employee?.employmentType ?? "FULL_TIME",
    status: employee?.status ?? "ACTIVE",
    departmentId: employee?.departmentId ?? "",
    positionId: employee?.positionId ?? "",
    managerId: employee?.managerId ?? "",
    baseSalary: employee ? String(employee.baseSalary ?? 0) : "",
    bankName: employee?.bankName ?? "",
    bankAccountNo: employee?.bankAccountNo ?? "",
    emergencyContact: employee?.emergencyContact ?? "",
    emergencyPhone: employee?.emergencyPhone ?? "",
  };
}

function SectionTitle({ children }: { children: string }) {
  return (
    <h3 className="col-span-full text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </h3>
  );
}

function EmployeeFormInner({
  employee,
  currentEmployeeId,
  onSaved,
  onClose,
}: {
  employee: EmployeeFormEmployee | null;
  currentEmployeeId: string | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const { t, isMy } = useT();
  const [saving, setSaving] = useState(false);
  const [departments, setDepartments] = useState<DeptLite[]>([]);
  const [positions, setPositions] = useState<PosLite[]>([]);
  const [managers, setManagers] = useState<ManagerLite[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/org-structure")
        .then((r) => r.json())
        .catch(() => null),
      fetch("/api/employees?pageSize=200")
        .then((r) => r.json())
        .catch(() => null),
    ]).then(([org, empList]) => {
      if (cancelled) return;
      if (org?.departments) setDepartments(org.departments);
      if (org?.positions) setPositions(org.positions);
      if (empList?.employees) setManagers(empList.employees);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: buildDefaults(employee),
  });

  const deptFilter = form.watch("departmentId");
  const positionOptions = useMemo(() => {
    const current = employee?.positionId ?? "";
    if (!deptFilter) return positions;
    const filtered = positions.filter(
      (p) => p.departmentId === deptFilter || p.id === current
    );
    return filtered.length > 0 ? filtered : positions;
  }, [positions, deptFilter, employee]);

  const managerOptions = managers.filter(
    (m) => m.id !== currentEmployeeId && m.id !== employee?.id
  );

  async function onSubmit(values: FormValues) {
    setSaving(true);
    const payload = {
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      fullNameMy: values.fullNameMy.trim() || null,
      email: values.email.trim(),
      phone: values.phone.trim() || null,
      dateOfBirth: values.dateOfBirth || null,
      gender: values.gender || null,
      maritalStatus: values.maritalStatus || null,
      nationality: values.nationality.trim() || null,
      nrcNo: values.nrcNo.trim() || null,
      address: values.address.trim() || null,
      photoUrl: values.photoUrl.trim() || null,
      joinDate: values.joinDate,
      employmentType: values.employmentType,
      status: values.status,
      departmentId: values.departmentId || null,
      positionId: values.positionId || null,
      managerId: values.managerId || null,
      baseSalary: values.baseSalary === "" ? 0 : Number(values.baseSalary),
      bankName: values.bankName.trim() || null,
      bankAccountNo: values.bankAccountNo.trim() || null,
      emergencyContact: values.emergencyContact.trim() || null,
      emergencyPhone: values.emergencyPhone.trim() || null,
    };
    try {
      const res = await fetch(
        employee ? `/api/employees/${employee.id}` : "/api/employees",
        {
          method: employee ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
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
        title: employee ? t("common.updated") : t("common.created"),
        description: data.employee
          ? `${data.employee.employeeNo} · ${data.employee.firstName} ${data.employee.lastName}`
          : undefined,
      });
      onSaved();
      onClose();
    } catch {
      toast({
        title: t("common.error"),
        description: "Could not reach the server. Please try again.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
        {/* ── Personal ── */}
        <div className="grid gap-4 md:grid-cols-2">
          <SectionTitle>{t("employees.sectionPersonal")}</SectionTitle>
          <FormField
            control={form.control}
            name="firstName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.firstName")} *</FormLabel>
                <FormControl>
                  <Input placeholder="Aung" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="lastName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.lastName")} *</FormLabel>
                <FormControl>
                  <Input placeholder="Kyaw" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="fullNameMy"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.nameMy")}</FormLabel>
                <FormControl>
                  <Input placeholder="အောင်ကျော်" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("common.email")} *</FormLabel>
                <FormControl>
                  <Input type="email" placeholder="aung.kyaw@company.mm" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="phone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("common.phone")}</FormLabel>
                <FormControl>
                  <Input placeholder="+959 7xx xxx xxx" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="dateOfBirth"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.dob")}</FormLabel>
                <FormControl>
                  <Input type="date" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="gender"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.gender")}</FormLabel>
                <Select
                  value={field.value || NONE}
                  onValueChange={(v) => field.onChange(v === NONE ? "" : v)}
                >
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={t("common.select")} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value={NONE} className={isMy ? "mm-text" : ""}>
                      {`— ${t("common.notSpecified")} —`}
                    </SelectItem>
                    {GENDERS.map((g) => (
                      <SelectItem
                        key={g}
                        value={g}
                        className={isMy ? "mm-text" : ""}
                      >
                        {t(`status.${g}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="maritalStatus"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.maritalStatus")}</FormLabel>
                <Select
                  value={field.value || NONE}
                  onValueChange={(v) => field.onChange(v === NONE ? "" : v)}
                >
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={t("common.select")} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value={NONE} className={isMy ? "mm-text" : ""}>
                      {`— ${t("common.notSpecified")} —`}
                    </SelectItem>
                    {MARITAL_STATUSES.map((m) => (
                      <SelectItem
                        key={m}
                        value={m}
                        className={isMy ? "mm-text" : ""}
                      >
                        {t(`status.${m}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="nrcNo"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.nrc")}</FormLabel>
                <FormControl>
                  <Input placeholder="13/Matha(N)230084" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="nationality"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.nationality")}</FormLabel>
                <FormControl>
                  <Input placeholder="Myanmar" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="address"
            render={({ field }) => (
              <FormItem className="md:col-span-2">
                <FormLabel>{t("common.address")}</FormLabel>
                <FormControl>
                  <Textarea rows={2} placeholder="Township, City, Region" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <Separator />

        {/* ── Employment ── */}
        <div className="grid gap-4 md:grid-cols-2">
          <SectionTitle>{t("employees.sectionEmployment")}</SectionTitle>
          <div className="space-y-1.5">
            <Label>{t("employees.employeeNo")}</Label>
            <Input
              value={employee?.employeeNo ?? "Auto-generated on save"}
              disabled
              className="font-mono text-xs text-muted-foreground"
            />
          </div>
          <FormField
            control={form.control}
            name="joinDate"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.joinDate")} *</FormLabel>
                <FormControl>
                  <Input type="date" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="employmentType"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.employmentType")} *</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={t("common.select")} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {EMPLOYMENT_TYPES.map((ty) => (
                      <SelectItem
                        key={ty}
                        value={ty}
                        className={isMy ? "mm-text" : ""}
                      >
                        {t(`status.${ty}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="status"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("common.status")} *</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={t("common.select")} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {EMPLOYEE_STATUSES.map((s) => (
                      <SelectItem
                        key={s}
                        value={s}
                        className={isMy ? "mm-text" : ""}
                      >
                        {t(`status.${s}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="departmentId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("common.department")}</FormLabel>
                <Select
                  value={field.value || NONE}
                  onValueChange={(v) => field.onChange(v === NONE ? "" : v)}
                >
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={t("common.selectDepartment")} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value={NONE} className={isMy ? "mm-text" : ""}>
                      {`— ${t("employees.noDepartment")} —`}
                    </SelectItem>
                    {departments.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        <MmText>{d.name}</MmText>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="positionId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("common.position")}</FormLabel>
                <Select
                  value={field.value || NONE}
                  onValueChange={(v) => field.onChange(v === NONE ? "" : v)}
                >
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={t("common.select")} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value={NONE} className={isMy ? "mm-text" : ""}>
                      {`— ${t("employees.noPosition")} —`}
                    </SelectItem>
                    {positionOptions.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        <MmText>{p.title}</MmText>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="managerId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("common.manager")}</FormLabel>
                <Select
                  value={field.value || NONE}
                  onValueChange={(v) => field.onChange(v === NONE ? "" : v)}
                >
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={t("common.select")} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value={NONE} className={isMy ? "mm-text" : ""}>
                      {`— ${t("employees.noManager")} —`}
                    </SelectItem>
                    {managerOptions.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.firstName} {m.lastName} ({m.employeeNo})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="baseSalary"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.baseSalary")}</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    min={0}
                    step={1000}
                    placeholder="500000"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <Separator />

        {/* ── Bank & Emergency ── */}
        <div className="grid gap-4 md:grid-cols-2">
          <SectionTitle>{t("employees.sectionBank")}</SectionTitle>
          <FormField
            control={form.control}
            name="bankName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.bankName")}</FormLabel>
                <FormControl>
                  <Input placeholder="KBZ Bank" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="bankAccountNo"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.bankAccount")}</FormLabel>
                <FormControl>
                  <Input placeholder="0-XXX-XXX-XXX" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="emergencyContact"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.emergencyContact")}</FormLabel>
                <FormControl>
                  <Input placeholder="Contact person name" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="emergencyPhone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("employees.emergencyPhone")}</FormLabel>
                <FormControl>
                  <Input placeholder="+959 7xx xxx xxx" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <Separator />

        {/* ── Photo ── */}
        <FormField
          control={form.control}
          name="photoUrl"
          render={({ field }) => (
            <FormItem>
              <FormControl>
                <ImageUploadField
                  label={t("employees.photo")}
                  description="Square headshot recommended"
                  value={field.value}
                  onChange={field.onChange}
                  disabled={saving}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <DialogFooter className="gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={saving}
          >
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {employee ? t("common.saveChanges") : t("common.create")}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

export function EmployeeFormDialog({
  open,
  onOpenChange,
  employee,
  currentEmployeeId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: EmployeeFormEmployee | null;
  currentEmployeeId: string | null;
  onSaved: () => void;
}) {
  const { t } = useT();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {employee
              ? `${t("employees.edit")} · ${employee.employeeNo}`
              : t("employees.add")}
          </DialogTitle>
          <DialogDescription>
            {employee
              ? "Update the employee profile. All changes are recorded in the audit log."
              : "Create a new employee record. The employee number is generated automatically."}
          </DialogDescription>
        </DialogHeader>
        <EmployeeFormInner
          key={employee?.id ?? "new"}
          employee={employee}
          currentEmployeeId={currentEmployeeId}
          onSaved={onSaved}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
