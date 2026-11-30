// Domain constants — SQLite has no enums, so status fields are constrained here.

export const ROLES = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER", "EMPLOYEE"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  HR: "HR",
  MANAGER: "Manager",
  EMPLOYEE: "Employee",
};

export const EMPLOYEE_STATUSES = [
  "ACTIVE",
  "RETIRED",
  "RESIGNED",
  "TRANSFERRED",
  "SUSPENDED",
  "DECEASED",
  "OTHER",
] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const EMPLOYEE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Active",
  RETIRED: "Retired",
  RESIGNED: "Resigned",
  TRANSFERRED: "Transferred",
  SUSPENDED: "Suspended",
  DECEASED: "Deceased",
  OTHER: "Other",
};

export const EMPLOYMENT_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN"] as const;

export const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  FULL_TIME: "Full-time",
  PART_TIME: "Part-time",
  CONTRACT: "Contract",
  INTERN: "Intern",
};

export const GENDERS = ["MALE", "FEMALE", "OTHER"] as const;
export const MARITAL_STATUSES = ["SINGLE", "MARRIED", "DIVORCED", "WIDOWED"] as const;

export const ATTENDANCE_STATUSES = [
  "PRESENT",
  "LATE",
  "HALF_DAY",
  "ABSENT",
  "ON_LEAVE",
  "HOLIDAY",
] as const;

export const ATTENDANCE_STATUS_LABELS: Record<string, string> = {
  PRESENT: "Present",
  LATE: "Late",
  HALF_DAY: "Half Day",
  ABSENT: "Absent",
  ON_LEAVE: "On Leave",
  HOLIDAY: "Holiday",
};

export const LEAVE_STATUSES = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const;

export const PAYROLL_PERIOD_STATUSES = ["DRAFT", "PROCESSING", "APPROVED", "PAID"] as const;
export const PAYROLL_STATUSES = ["PENDING", "APPROVED", "PAID"] as const;

export const CANDIDATE_STAGES = [
  "NEW",
  "SCREENING",
  "INTERVIEW",
  "OFFER",
  "HIRED",
  "REJECTED",
] as const;

export const DOCUMENT_CATEGORIES = ["CONTRACT", "ID", "CERTIFICATE", "POLICY", "OTHER"] as const;
export const ASSET_CATEGORIES = ["ELECTRONICS", "FURNITURE", "VEHICLE", "OTHER"] as const;
export const VEHICLE_TYPES = ["CAR", "MOTORCYCLE"] as const;
export const ASSET_STATUSES = ["AVAILABLE", "ASSIGNED", "MAINTENANCE", "RETIRED"] as const;
export const ASSET_CONDITIONS = ["NEW", "GOOD", "FAIR", "POOR"] as const;
export const ASSET_REQUEST_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
  "RETURNED",
] as const;

export const FONT_SCALES: { value: string; label: string; hint: string }[] = [
  { value: "0.9", label: "Small", hint: "90%" },
  { value: "1", label: "Default", hint: "100%" },
  { value: "1.1", label: "Large", hint: "110%" },
  { value: "1.2", label: "Extra Large", hint: "120%" },
];

// Money is integer MMK (kyat) everywhere.
export function formatMoney(kyat: number | null | undefined): string {
  if (kyat == null) return "-";
  return new Intl.NumberFormat("en-US").format(kyat) + " Ks";
}

export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d) : d;
  return (
    date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) +
    " " +
    date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
  );
}
