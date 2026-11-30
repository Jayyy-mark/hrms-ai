"use client";

// Universal RBAC + Company/Department-Scoped Global Search (OpenSearch-backed).
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  Building2,
  CalendarClock,
  CarFront,
  FileText,
  GraduationCap,
  Laptop,
  Loader2,
  Megaphone,
  Network,
  Search,
  UserCheck,
  UserRound,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n";
import { SCOPE_ALL, useShellStore } from "@/lib/shell-store";
import { cn } from "@/lib/utils";
import type { SearchEntityType } from "@/lib/opensearch";

type SearchResult = {
  type: SearchEntityType;
  id: string;
  title: string;
  subtitle: string | null;
  href: string;
};

const GROUP_LABELS: Record<SearchEntityType, string> = {
  employee: "Employees",
  department: "Departments",
  company: "Companies",
  position: "Positions",
  document: "Documents",
  asset: "Assets",
  asset_request: "Asset Requests",
  leave_request: "Leave Requests",
  announcement: "Announcements",
  job_opening: "Job Openings",
  candidate: "Candidates",
  training: "Training",
  payroll_period: "Payroll",
  shift: "Shifts",
};

const GROUP_ICONS: Record<SearchEntityType, React.ComponentType<{ className?: string }>> = {
  employee: UserRound,
  department: Network,
  company: Building2,
  position: Briefcase,
  document: FileText,
  asset: Laptop,
  asset_request: CarFront,
  leave_request: CalendarClock,
  announcement: Megaphone,
  job_opening: Briefcase,
  candidate: UserCheck,
  training: GraduationCap,
  payroll_period: Wallet,
  shift: CalendarClock,
};

function useSearchResults(query: string) {
  const [results, setResults] = useState<SearchResult[]>([]);
  const [fetching, setFetching] = useState(false);
  const selectedCompanyId = useShellStore((s) => s.selectedCompanyId);
  const trimmed = query.trim();
  const active = trimmed.length >= 2;

  useEffect(() => {
    if (trimmed.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setFetching(true);
      const params = new URLSearchParams({ q: trimmed });
      if (selectedCompanyId && selectedCompanyId !== SCOPE_ALL) {
        params.set("companyId", selectedCompanyId);
      }
      fetch(`/api/search?${params.toString()}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .then((data: { results?: SearchResult[] }) => {
          setResults(Array.isArray(data.results) ? data.results : []);
        })
        .catch(() => {
          // aborted or failed
        })
        .finally(() => setFetching(false));
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed, selectedCompanyId]);

  return { results: active ? results : [], loading: fetching && active };
}

function SearchResultsPanel({
  results,
  loading,
  query,
  onSelect,
}: {
  results: SearchResult[];
  loading: boolean;
  query: string;
  onSelect: (href: string) => void;
}) {
  const { t } = useT();

  const grouped = useMemo(() => {
    const map = new Map<SearchEntityType, SearchResult[]>();
    for (const r of results) {
      const arr = map.get(r.type) ?? [];
      arr.push(r);
      map.set(r.type, arr);
    }
    return map;
  }, [results]);

  if (query.trim().length < 2) return null;

  if (loading && results.length === 0) {
    return (
      <div className="flex items-center gap-2 px-3 py-4 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        {t("common.loading")}
      </div>
    );
  }

  if (results.length === 0) {
    return <p className="px-3 py-4 text-sm text-muted-foreground">{t("shell.searchNoResults")}</p>;
  }

  return (
    <div className="max-h-96 overflow-y-auto py-1">
      {[...grouped.entries()].map(([type, items]) => {
        const Icon = GROUP_ICONS[type] ?? Search;
        return (
          <div key={type}>
            <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              {GROUP_LABELS[type] ?? type}
            </p>
            {items.map((item) => (
              <button
                key={`${item.type}-${item.id}`}
                type="button"
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-accent"
                onClick={() => onSelect(item.href)}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{item.title}</span>
                  {item.subtitle && (
                    <span className="block truncate text-xs text-muted-foreground">{item.subtitle}</span>
                  )}
                </span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function GlobalSearch() {
  const router = useRouter();
  const { t } = useT();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { results, loading } = useSearchResults(query);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
        inputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onGlobalKey);
    return () => document.removeEventListener("keydown", onGlobalKey);
  }, []);

  // Close on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function select(href: string) {
    setOpen(false);
    setQuery("");
    router.push(href);
    router.refresh();
  }

  return (
    <div ref={wrapRef} className="relative hidden md:block">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        ref={inputRef}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder={`${t("shell.searchPlaceholder")} (Ctrl+K)`}
        aria-label={t("shell.searchOpen")}
        className={cn(
          "h-9 rounded-lg border-input bg-muted/50 pl-8 text-sm transition-all duration-200",
          open ? "w-80 sm:w-96 bg-background" : "w-56 lg:w-72"
        )}
      />
      {loading && query.trim().length >= 2 && (
        <Loader2 className="absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden />
      )}
      {open && query.trim().length >= 2 && (
        <div
          role="listbox"
          aria-label={t("shell.searchOpen")}
          className="absolute left-0 right-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border bg-popover shadow-lg"
        >
          <SearchResultsPanel results={results} loading={loading} query={query} onSelect={select} />
        </div>
      )}
    </div>
  );
}

/** Compact search for small screens — icon button plus an expanding row. */
export function MobileGlobalSearch() {
  const router = useRouter();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { results, loading } = useSearchResults(query);

  return (
    <div className="md:hidden">
      {open ? (
        <div className="px-3 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("shell.searchPlaceholder")}
              aria-label={t("shell.searchOpen")}
              className="h-9 bg-muted/50 pl-8"
            />
          </div>
          {query.trim().length >= 2 && (
            <div className="mt-1.5 overflow-hidden rounded-xl border bg-popover shadow-lg">
              <SearchResultsPanel
                results={results}
                loading={loading}
                query={query}
                onSelect={(href) => {
                  setOpen(false);
                  setQuery("");
                  router.push(href);
                  router.refresh();
                }}
              />
            </div>
          )}
        </div>
      ) : (
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("shell.searchOpen")}
          onClick={() => setOpen(true)}
        >
          <Search className="h-5 w-5" />
        </Button>
      )}
    </div>
  );
}
