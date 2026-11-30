"use client";

// Asset & Vehicle Requests module — compact DataTable + right-side detail/review drawer.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";
import { useT, T } from "@/lib/i18n";
import { useWebsiteRealtime } from "@/lib/realtime-client";
import { MmText } from "@/components/shared/mm-text";
import { StatCard } from "@/components/features/dashboard/stat-card";
import { formatDate, formatDateTime } from "@/lib/constants";
import {
  AlertTriangle,
  Bike,
  CalendarDays,
  Car,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  Loader2,
  MapPin,
  Package,
  Plus,
  RotateCcw,
  Search,
  Users,
  XCircle,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

export type AssetRequestFlags = {
  canReview: boolean;
  hasProfile: boolean;
  employeeId: string | null;
};

type EmployeeSummary = {
  id: string;
  employeeNo: string;
  firstName: string;
  lastName: string;
  fullNameMy: string | null;
  department: { name: string; nameMy: string | null } | null;
};

type AssetSummary = {
  id: string;
  assetTag: string;
  name: string;
  category: string;
  subCategory: string | null;
  capacity?: number | null;
  serialNo: string | null;
  status: string;
  condition?: string;
};

type DriverSummary = {
  id: string;
  name: string;
  nameMy: string | null;
  phone: string;
  licenseNo: string | null;
  status: string;
};

type AssetRequestRow = {
  id: string;
  requestNo: string;
  employeeId: string;
  employee: EmployeeSummary;
  category: string;
  vehicleType: string | null;
  requestDate: string;
  startTime: string | null;
  returnTime: string | null;
  startLocation: string | null;
  endLocation: string | null;
  passengers: number | null;
  waitingTime: boolean;
  purpose: string;
  status: string;
  assignedAssetId: string | null;
  assignedAsset: AssetSummary | null;
  driverId?: string | null;
  driver?: DriverSummary | null;
  reviewedBy: { id: string; name: string } | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  returnedAt: string | null;
  createdAt: string;
};

type AvailabilitySummary = {
  cars: { total: number; available: number; assigned: number; maintenance: number };
  motorcycles: { total: number; available: number; assigned: number; maintenance: number };
  otherVehicles: { total: number; available: number };
  availableAssets: AssetSummary[];
};

type RequestForm = {
  category: string;
  vehicleType: string;
  requestDate: string;
  startTime: string;
  returnTime: string;
  startLocation: string;
  endLocation: string;
  passengers: string;
  waitingTime: boolean;
  purpose: string;
};

// ─── Helpers ─────────────────────────────────────────────────────────

const ALL = "__all__";
const CATEGORIES = ["VEHICLE", "ELECTRONICS", "FURNITURE", "OTHER"] as const;
const STATUS_FILTERS = [ALL, "PENDING", "APPROVED", "REJECTED", "RETURNED", "CANCELLED"] as const;

function todayInput(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const INITIAL_FORM: RequestForm = {
  category: "VEHICLE",
  vehicleType: "CAR",
  requestDate: todayInput(),
  startTime: "09:00",
  returnTime: "",
  startLocation: "",
  endLocation: "",
  passengers: "1",
  waitingTime: false,
  purpose: "",
};

function statusBadgeVariant(
  status: string
): "warning" | "success" | "destructive" | "info" | "secondary" {
  switch (status) {
    case "PENDING":
      return "warning";
    case "APPROVED":
      return "success";
    case "REJECTED":
      return "destructive";
    case "RETURNED":
      return "info";
    default:
      return "secondary";
  }
}

function EmployeeDisplay({ employee }: { employee: EmployeeSummary }) {
  const { isMy } = useT();
  const en = `${employee.firstName} ${employee.lastName}`.trim();
  if (isMy && employee.fullNameMy) return <MmText>{employee.fullNameMy}</MmText>;
  return <>{en}</>;
}

function TypeBadge({ category, vehicleType }: { category: string; vehicleType: string | null }) {
  if (category === "VEHICLE") {
    if (vehicleType === "MOTORCYCLE") {
      return (
        <span className="inline-flex items-center gap-1.5 text-sm">
          <Bike className="size-4 text-muted-foreground" />
          <span>Motorcycle</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-sm">
        <Car className="size-4 text-muted-foreground" />
        <span>Car</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <Package className="size-4 text-muted-foreground" />
      <span>{category.charAt(0) + category.slice(1).toLowerCase()}</span>
    </span>
  );
}

// ─── Component ───────────────────────────────────────────────────────

export function AssetRequestsClient({ flags }: { flags: AssetRequestFlags }) {
  const { t } = useT();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState<AssetRequestRow[]>([]);
  const [total, setTotal] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [availability, setAvailability] = useState<AvailabilitySummary>({
    cars: { total: 0, available: 0, assigned: 0, maintenance: 0 },
    motorcycles: { total: 0, available: 0, assigned: 0, maintenance: 0 },
    otherVehicles: { total: 0, available: 0 },
    availableAssets: [],
  });

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>(ALL);
  const [vehicleFilter, setVehicleFilter] = useState<string>(ALL);
  const [search, setSearch] = useState("");

  // Create Dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<RequestForm>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);

  // Right-side Detail & Review Drawer
  const [selectedRequest, setSelectedRequest] = useState<AssetRequestRow | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<string>("");
  const [drivers, setDrivers] = useState<DriverSummary[]>([]);
  const [selectedDriverId, setSelectedDriverId] = useState<string>("__none__");
  const [reviewNote, setReviewNote] = useState("");
  const [acting, setActing] = useState(false);

  const fetchRequests = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== ALL) params.set("status", statusFilter);
      if (vehicleFilter !== ALL) params.set("vehicleType", vehicleFilter);
      if (search.trim()) params.set("q", search.trim());
      params.set("pageSize", "50");

      const res = await fetch(`/api/asset-requests?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load asset requests");

      setRequests(data.requests ?? []);
      setTotal(data.total ?? 0);
      setPendingCount(data.pendingCount ?? 0);
      if (data.availability) setAvailability(data.availability);
    } catch (e) {
      if (!silent) {
        toast({
          title: "Error",
          description: e instanceof Error ? e.message : "Could not load asset requests",
          variant: "destructive",
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [statusFilter, vehicleFilter, search, toast]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const fetchDrivers = useCallback(async () => {
    try {
      const res = await fetch("/api/drivers");
      if (!res.ok) return;
      const data = await res.json();
      setDrivers(data.drivers ?? []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchDrivers();
  }, [fetchDrivers]);

  useWebsiteRealtime(
    "asset_request",
    useCallback(() => {
      fetchRequests(true);
      fetchDrivers();
    }, [fetchRequests, fetchDrivers])
  );

  // Filter available assets strictly for the requested category/vehicleType (e.g., CAR -> only cars)
  const filteredAvailableForDrawer = useMemo(() => {
    if (!selectedRequest) return [];
    const list = availability.availableAssets.filter((a) => {
      if (a.category !== selectedRequest.category) return false;
      if (selectedRequest.category === "VEHICLE" && selectedRequest.vehicleType) {
        return a.subCategory === selectedRequest.vehicleType;
      }
      return true;
    });
    list.sort((a, b) => a.assetTag.localeCompare(b.assetTag));
    return list;
  }, [availability.availableAssets, selectedRequest]);

  const matchingAvailableCount = filteredAvailableForDrawer.length;

  function openCreate() {
    setForm({ ...INITIAL_FORM, requestDate: todayInput() });
    setCreateOpen(true);
  }

  function openDrawer(req: AssetRequestRow) {
    setSelectedRequest(req);
    setReviewNote("");
    const firstMatch = availability.availableAssets.find(
      (a) =>
        a.category === req.category &&
        (req.category !== "VEHICLE" || !req.vehicleType || a.subCategory === req.vehicleType)
    );
    setSelectedAssetId(firstMatch?.id ?? "");
    const firstAvailDriver = drivers.find((d) => d.status === "AVAILABLE");
    setSelectedDriverId(
      req.category === "VEHICLE" && req.vehicleType === "CAR"
        ? firstAvailDriver?.id ?? "__none__"
        : "__none__"
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!form.purpose.trim()) {
      toast({ title: "Purpose is required", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        category: form.category,
        vehicleType: form.category === "VEHICLE" ? form.vehicleType : null,
        requestDate: form.requestDate,
        startTime: form.startTime.trim() || null,
        returnTime: form.returnTime.trim() || null,
        startLocation: form.startLocation.trim() || null,
        endLocation: form.endLocation.trim() || null,
        passengers: form.category === "VEHICLE" ? Number(form.passengers) || 1 : null,
        waitingTime: form.category === "VEHICLE" ? form.waitingTime : false,
        purpose: form.purpose.trim(),
      };

      const res = await fetch("/api/asset-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit request");

      toast({ title: t("assetRequests.submitted") });
      setCreateOpen(false);
      await fetchRequests();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to submit",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAction(
    id: string,
    action: "APPROVE" | "REJECT" | "CANCEL" | "RETURN",
    extra?: { assignedAssetId?: string; driverId?: string | null; reviewNote?: string }
  ) {
    setActing(true);
    try {
      const res = await fetch(`/api/asset-requests/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action failed");

      const msgKey =
        action === "APPROVE"
          ? "assetRequests.approved"
          : action === "REJECT"
            ? "assetRequests.rejected"
            : action === "RETURN"
              ? "assetRequests.returned"
              : "assetRequests.cancelled";
      toast({ title: t(msgKey) });
      setSelectedRequest(null);
      await fetchRequests();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Action failed",
        variant: "destructive",
      });
    } finally {
      setActing(false);
    }
  }

  const isDrawerOwner =
    !!selectedRequest && !!flags.employeeId && selectedRequest.employeeId === flags.employeeId;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            <T k="assetRequests.title" />
          </h1>
          <p className="text-sm text-muted-foreground">
            <T k="assetRequests.subtitle" />
          </p>
        </div>
        {flags.hasProfile && (
          <Button onClick={openCreate}>
            <Plus className="mr-2 size-4" />
            <T k="assetRequests.newRequest" />
          </Button>
        )}
      </div>

      {/* Live Availability & Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t("assetRequests.availableCars")}
          value={`${availability.cars.available} / ${availability.cars.total}`}
          sub={`${availability.cars.assigned} assigned · ${availability.cars.maintenance} maintenance`}
          icon={Car}
        />
        <StatCard
          label={t("assetRequests.availableMotorcycles")}
          value={`${availability.motorcycles.available} / ${availability.motorcycles.total}`}
          sub={`${availability.motorcycles.assigned} assigned · ${availability.motorcycles.maintenance} maintenance`}
          icon={Bike}
        />
        <StatCard
          label={t("assetRequests.pendingRequests")}
          value={String(pendingCount)}
          icon={Clock}
        />
        <StatCard
          label={t("assetRequests.totalRequests")}
          value={String(total)}
          icon={ClipboardList}
        />
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {STATUS_FILTERS.map((s) => (
              <Button
                key={s}
                size="sm"
                variant={statusFilter === s ? "default" : "outline"}
                onClick={() => setStatusFilter(s)}
              >
                {s === ALL ? "All" : s.charAt(0) + s.slice(1).toLowerCase()}
              </Button>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Select value={vehicleFilter} onValueChange={setVehicleFilter}>
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="All vehicles" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All Types</SelectItem>
                <SelectItem value="CAR">Car</SelectItem>
                <SelectItem value="MOTORCYCLE">Motorcycle</SelectItem>
              </SelectContent>
            </Select>

            <div className="relative w-full sm:w-60">
              <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search REQ#, employee, place…"
                className="pl-8"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Clean, Compact DataTable (click row or View to open right drawer) */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-3 p-6">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : requests.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
              <Car className="mb-2 size-8 opacity-40" />
              <p className="text-sm">
                <T k="assetRequests.empty" />
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28"><T k="assetRequests.requestNo" /></TableHead>
                  <TableHead>Employee</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Schedule</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {requests.map((r) => (
                  <TableRow
                    key={r.id}
                    onClick={() => openDrawer(r)}
                    className="cursor-pointer transition-colors hover:bg-muted/50"
                  >
                    <TableCell className="font-mono text-xs font-semibold">
                      {r.requestNo}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">
                        <EmployeeDisplay employee={r.employee} />
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {r.employee.employeeNo}
                        {r.employee.department ? ` · ${r.employee.department.name}` : ""}
                      </div>
                    </TableCell>
                    <TableCell>
                      <TypeBadge category={r.category} vehicleType={r.vehicleType} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm">
                      <div>{formatDate(r.requestDate)}</div>
                      {(r.startTime || r.returnTime) && (
                        <div className="text-xs text-muted-foreground">
                          {r.startTime ?? "—"}
                          {r.returnTime ? ` → ${r.returnTime}` : ""}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusBadgeVariant(r.status)}>{r.status}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon"
                              variant="outline"
                              aria-label="View"
                              className="size-8"
                              onClick={(e) => {
                                e.stopPropagation();
                                openDrawer(r);
                              }}
                            >
                              <Eye className="size-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>View</TooltipContent>
                        </Tooltip>

                        {flags.canReview && r.status === "PENDING" && (
                          <>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  size="icon"
                                  variant="outline"
                                  aria-label="Approve"
                                  className="size-8 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 hover:text-emerald-700 dark:text-emerald-400"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openDrawer(r);
                                  }}
                                >
                                  <CheckCircle2 className="size-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Approve</TooltipContent>
                            </Tooltip>

                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  size="icon"
                                  variant="outline"
                                  aria-label="Reject"
                                  className="size-8 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                  disabled={acting}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAction(r.id, "REJECT");
                                  }}
                                >
                                  <XCircle className="size-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Reject</TooltipContent>
                            </Tooltip>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Right-Side Detail & Review Drawer */}
      <Sheet open={!!selectedRequest} onOpenChange={(open) => !open && setSelectedRequest(null)}>
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-lg">
          {selectedRequest && (
            <>
              {/* Sticky Top Header */}
              <SheetHeader className="border-b bg-background px-6 py-4 text-left">
                <div className="flex items-center gap-2.5 pr-8">
                  <SheetTitle className="font-mono text-lg font-semibold">
                    {selectedRequest.requestNo}
                  </SheetTitle>
                  <Badge variant={statusBadgeVariant(selectedRequest.status)}>
                    {selectedRequest.status}
                  </Badge>
                </div>
                <SheetDescription className="text-xs">
                  Submitted on {formatDateTime(selectedRequest.createdAt)}
                </SheetDescription>
              </SheetHeader>

              {/* Soft Tinted Scrollable Body with White Section Cards */}
              <div className="min-w-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden bg-muted/40 p-5">
                {/* Requester Card */}
                <div className="rounded-xl border border-border/60 bg-background p-4 shadow-xs">
                  <p className="mb-3 text-sm font-semibold text-foreground">
                    Requester
                  </p>
                  <div className="grid grid-cols-2 gap-3 rounded-lg border border-border/50 p-3 text-sm">
                    <div>
                      <span className="text-xs text-muted-foreground">Employee</span>
                      <div className="mt-0.5 font-medium">
                        <EmployeeDisplay employee={selectedRequest.employee} />
                      </div>
                    </div>
                    <div>
                      <span className="text-xs text-muted-foreground">ID & Department</span>
                      <div className="mt-0.5 font-medium">
                        {selectedRequest.employee.employeeNo}
                        {selectedRequest.employee.department
                          ? ` · ${selectedRequest.employee.department.name}`
                          : ""}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Request Details Card */}
                <div className="rounded-xl border border-border/60 bg-background p-4 shadow-xs">
                  <p className="mb-3 text-sm font-semibold text-foreground">
                    Request Details
                  </p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-border/50 p-3 text-sm">
                    <div>
                      <span className="text-xs text-muted-foreground">Type</span>
                      <div className="mt-0.5 font-medium">
                        <TypeBadge
                          category={selectedRequest.category}
                          vehicleType={selectedRequest.vehicleType}
                        />
                      </div>
                    </div>
                    <div>
                      <span className="text-xs text-muted-foreground">Date</span>
                      <div className="mt-0.5 flex items-center gap-1.5 font-medium">
                        <CalendarDays className="size-3.5 text-muted-foreground" />
                        {formatDate(selectedRequest.requestDate)}
                      </div>
                    </div>
                    <div>
                      <span className="text-xs text-muted-foreground">Time</span>
                      <div className="mt-0.5 flex items-center gap-1.5 font-medium">
                        <Clock className="size-3.5 text-muted-foreground" />
                        {selectedRequest.startTime ?? "—"}
                        {selectedRequest.returnTime ? ` → ${selectedRequest.returnTime}` : ""}
                      </div>
                    </div>
                    {selectedRequest.category === "VEHICLE" && (
                      <div>
                        <span className="text-xs text-muted-foreground">Passengers & Waiting</span>
                        <div className="mt-0.5 flex items-center gap-2 font-medium">
                          <span className="inline-flex items-center gap-1">
                            <Users className="size-3.5 text-muted-foreground" />
                            {selectedRequest.passengers ?? 1}
                          </span>
                          <Badge variant="outline" className="text-[11px]">
                            Waiting: {selectedRequest.waitingTime ? "Yes" : "No"}
                          </Badge>
                        </div>
                      </div>
                    )}
                    {(selectedRequest.startLocation || selectedRequest.endLocation) && (
                      <div className="col-span-2">
                        <span className="text-xs text-muted-foreground">Route / Location</span>
                        <div className="mt-0.5 flex items-center gap-1.5 font-medium">
                          <MapPin className="size-3.5 shrink-0 text-muted-foreground" />
                          <MmText>
                            {`${selectedRequest.startLocation ?? "—"} → ${selectedRequest.endLocation ?? "—"}`}
                          </MmText>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Purpose Card */}
                <div className="rounded-xl border border-border/60 bg-background p-4 shadow-xs">
                  <p className="mb-3 text-sm font-semibold text-foreground">
                    <T k="assetRequests.purpose" />
                  </p>
                  <div className="rounded-lg border border-border/50 p-3 text-sm">
                    <MmText>{selectedRequest.purpose}</MmText>
                  </div>
                </div>

                {/* Assigned Vehicle / Asset Card */}
                {selectedRequest.assignedAsset && (
                  <div className="rounded-xl border border-border/60 bg-background p-4 shadow-xs">
                    <p className="mb-3 text-sm font-semibold text-foreground">
                      <T k="assetRequests.assignedAsset" />
                    </p>
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm">
                      <div className="font-medium">{selectedRequest.assignedAsset.name}</div>
                      <div className="mt-0.5 font-mono text-xs text-muted-foreground">
                        {selectedRequest.assignedAsset.assetTag}
                        {selectedRequest.assignedAsset.serialNo
                          ? ` · ${selectedRequest.assignedAsset.serialNo}`
                          : ""}
                      </div>
                    </div>
                  </div>
                )}

                {/* Review Summary Card */}
                {selectedRequest.reviewedBy && (
                  <div className="rounded-xl border border-border/60 bg-background p-4 shadow-xs">
                    <p className="mb-3 text-sm font-semibold text-foreground">
                      Review Summary
                    </p>
                    <div className="space-y-1.5 rounded-lg border border-border/50 p-3 text-sm">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Reviewed by {selectedRequest.reviewedBy.name}</span>
                        {selectedRequest.reviewedAt && (
                          <span>{formatDateTime(selectedRequest.reviewedAt)}</span>
                        )}
                      </div>
                      {selectedRequest.driver && (
                        <div className="mt-1 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                          <Users className="size-3.5 shrink-0" />
                          <span>
                            Driver: {selectedRequest.driver.name} ({selectedRequest.driver.phone})
                            {selectedRequest.driver.licenseNo ? ` · ${selectedRequest.driver.licenseNo}` : ""}
                          </span>
                        </div>
                      )}
                      {selectedRequest.reviewNote && (
                        <p className="text-sm">
                          <MmText>{selectedRequest.reviewNote}</MmText>
                        </p>
                      )}
                      {selectedRequest.returnedAt && (
                        <p className="text-xs text-muted-foreground">
                          Returned on {formatDateTime(selectedRequest.returnedAt)}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Availability & Decision Card (Admin / Reviewer on PENDING) */}
                {flags.canReview && selectedRequest.status === "PENDING" && (
                  <div className="rounded-xl border border-border/60 bg-background p-4 shadow-xs space-y-3.5">
                    <p className="text-sm font-semibold text-foreground">
                      Availability & Assignment
                    </p>

                    <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-border/50 p-3 text-xs">
                      <div className="flex items-center gap-2 font-medium">
                        <Car className="size-4 text-primary" />
                        <span>
                          Cars: {availability.cars.available}/{availability.cars.total} free
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-medium">
                        <Bike className="size-4 text-primary" />
                        <span>
                          Cycles: {availability.motorcycles.available}/
                          {availability.motorcycles.total} free
                        </span>
                      </div>
                    </div>

                    {matchingAvailableCount === 0 && (
                      <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                        <span>
                          <T k="assetRequests.noVehiclesAvailable" />
                        </span>
                      </div>
                    )}

                    <div className="min-w-0 space-y-1.5">
                      <Label className="text-xs text-muted-foreground">
                        <T k="assetRequests.selectAsset" />
                      </Label>
                      <Select value={selectedAssetId} onValueChange={setSelectedAssetId}>
                        <SelectTrigger className="w-full min-w-0 overflow-hidden [&>span]:truncate">
                          <SelectValue
                            placeholder={
                              selectedRequest.category === "VEHICLE" && selectedRequest.vehicleType === "CAR"
                                ? "Choose an available car…"
                                : selectedRequest.category === "VEHICLE" && selectedRequest.vehicleType === "MOTORCYCLE"
                                ? "Choose an available motorcycle…"
                                : "Choose an available asset…"
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {filteredAvailableForDrawer.length === 0 ? (
                            <SelectItem value="__none__" disabled>
                              No available {selectedRequest.vehicleType === "CAR" ? "cars" : selectedRequest.vehicleType === "MOTORCYCLE" ? "motorcycles" : "assets"}
                            </SelectItem>
                          ) : (
                            filteredAvailableForDrawer.map((a) => (
                              <SelectItem key={a.id} value={a.id}>
                                [{a.subCategory ?? a.category}] {a.assetTag} — {a.name}
                                {a.serialNo ? ` (${a.serialNo})` : ""}
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                    </div>

                    {selectedRequest.category === "VEHICLE" && selectedRequest.vehicleType === "CAR" && (
                      <div className="min-w-0 space-y-1.5">
                        <Label className="text-xs text-muted-foreground">
                          Assign Driver (Optional)
                        </Label>
                        <Select value={selectedDriverId} onValueChange={setSelectedDriverId}>
                          <SelectTrigger className="w-full min-w-0 overflow-hidden [&>span]:truncate">
                            <SelectValue placeholder="Choose a driver…" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none__">No driver (Self-drive)</SelectItem>
                            {drivers.map((d) => (
                              <SelectItem key={d.id} value={d.id}>
                                {d.name} ({d.phone}) — {d.status}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">
                        <T k="assetRequests.reviewNote" />
                      </Label>
                      <Textarea
                        rows={2}
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                        placeholder="Optional note (e.g. driver info, or reason for rejection)"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Sticky Bottom Footer */}
              <div className="border-t bg-background px-6 py-4">
                {flags.canReview && selectedRequest.status === "PENDING" ? (
                  <div className="grid grid-cols-2 gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      disabled={acting}
                      onClick={() =>
                        handleAction(selectedRequest.id, "REJECT", { reviewNote })
                      }
                    >
                      {acting ? (
                        <Loader2 className="mr-2 size-4 animate-spin" />
                      ) : (
                        <XCircle className="mr-2 size-4" />
                      )}
                      <T k="assetRequests.reject" />
                    </Button>

                    <Button
                      type="button"
                      className="w-full"
                      disabled={acting || !selectedAssetId || selectedAssetId === "__none__"}
                      onClick={() =>
                        handleAction(selectedRequest.id, "APPROVE", {
                          assignedAssetId: selectedAssetId,
                          driverId:
                            selectedRequest.category === "VEHICLE" &&
                            selectedRequest.vehicleType === "CAR" &&
                            selectedDriverId !== "__none__"
                              ? selectedDriverId
                              : null,
                          reviewNote,
                        })
                      }
                    >
                      {acting ? (
                        <Loader2 className="mr-2 size-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="mr-2 size-4" />
                      )}
                      <T k="assetRequests.approve" />
                    </Button>
                  </div>
                ) : (flags.canReview || isDrawerOwner) && selectedRequest.status === "APPROVED" ? (
                  <div className="grid grid-cols-2 gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      onClick={() => setSelectedRequest(null)}
                    >
                      Close
                    </Button>
                    <Button
                      type="button"
                      className="w-full"
                      disabled={acting}
                      onClick={() => handleAction(selectedRequest.id, "RETURN")}
                    >
                      {acting ? (
                        <Loader2 className="mr-2 size-4 animate-spin" />
                      ) : (
                        <RotateCcw className="mr-2 size-4" />
                      )}
                      <T k="assetRequests.markReturned" />
                    </Button>
                  </div>
                ) : isDrawerOwner && selectedRequest.status === "PENDING" ? (
                  <div className="grid grid-cols-2 gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      onClick={() => setSelectedRequest(null)}
                    >
                      Close
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      className="w-full"
                      disabled={acting}
                      onClick={() => handleAction(selectedRequest.id, "CANCEL")}
                    >
                      {acting && <Loader2 className="mr-2 size-4 animate-spin" />}
                      <T k="assetRequests.cancel" />
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => setSelectedRequest(null)}
                  >
                    Close
                  </Button>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Create Request Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle><T k="assetRequests.newRequest" /></DialogTitle>
            <DialogDescription>
              Submit a vehicle or asset request for admin approval.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select
                  value={form.category}
                  onValueChange={(v) => setForm((f) => ({ ...f, category: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c.charAt(0) + c.slice(1).toLowerCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {form.category === "VEHICLE" && (
                <div className="space-y-1.5">
                  <Label><T k="assetRequests.vehicleType" /></Label>
                  <Select
                    value={form.vehicleType}
                    onValueChange={(v) => setForm((f) => ({ ...f, vehicleType: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CAR">
                        Car ({availability.cars.available} available)
                      </SelectItem>
                      <SelectItem value="MOTORCYCLE">
                        Motorcycle ({availability.motorcycles.available} available)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label><T k="assetRequests.requestDate" /></Label>
                <Input
                  type="date"
                  value={form.requestDate}
                  onChange={(e) => setForm((f) => ({ ...f, requestDate: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label><T k="assetRequests.startTime" /></Label>
                <Input
                  type="time"
                  value={form.startTime}
                  onChange={(e) => setForm((f) => ({ ...f, startTime: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label><T k="assetRequests.returnTime" /></Label>
                <Input
                  type="time"
                  value={form.returnTime}
                  onChange={(e) => setForm((f) => ({ ...f, returnTime: e.target.value }))}
                />
              </div>
            </div>

            {form.category === "VEHICLE" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label><T k="assetRequests.startLocation" /></Label>
                    <Input
                      value={form.startLocation}
                      onChange={(e) => setForm((f) => ({ ...f, startLocation: e.target.value }))}
                      placeholder="e.g. GTL"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label><T k="assetRequests.endLocation" /></Label>
                    <Input
                      value={form.endLocation}
                      onChange={(e) => setForm((f) => ({ ...f, endLocation: e.target.value }))}
                      placeholder="e.g. Lin သပြေကုန်း"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label><T k="assetRequests.passengers" /></Label>
                    <Input
                      type="number"
                      min={1}
                      max={50}
                      value={form.passengers}
                      onChange={(e) => setForm((f) => ({ ...f, passengers: e.target.value }))}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-md border px-3 py-2 sm:mt-6">
                    <Label htmlFor="waiting-switch" className="cursor-pointer">
                      <T k="assetRequests.waitingTime" /> (Yes / No)
                    </Label>
                    <Switch
                      id="waiting-switch"
                      checked={form.waitingTime}
                      onCheckedChange={(v) => setForm((f) => ({ ...f, waitingTime: v }))}
                    />
                  </div>
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <Label><T k="assetRequests.purpose" /></Label>
              <Textarea
                rows={3}
                value={form.purpose}
                onChange={(e) => setForm((f) => ({ ...f, purpose: e.target.value }))}
                placeholder="e.g. ပစ္စည်းသွားယူရန် / Client site visit"
                required
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="mr-2 size-4 animate-spin" />}
                Submit Request
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
