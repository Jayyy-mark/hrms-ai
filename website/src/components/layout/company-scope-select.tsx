"use client";

// Sidebar company scope select (superadmin only).
// "All companies" shows the whole group; picking a subsidiary narrows every
// company-scoped module (org chart, trees, lists) to that company.
// Choosing the main (root) company shows the whole group as well.
import { Building2, Building } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useShellStore, SCOPE_ALL } from "@/lib/shell-store";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type ScopeCompany = {
  id: string;
  name: string;
  nameMy: string | null;
  code: string;
  parentId: string | null;
};

export function CompanyScopeSelect({
  companies,
  collapsed = false,
}: {
  companies: ScopeCompany[];
  collapsed?: boolean;
}) {
  const { t, bi } = useT();
  const selectedCompanyId = useShellStore((s) => s.selectedCompanyId);
  const setSelectedCompanyId = useShellStore((s) => s.setSelectedCompanyId);

  const roots = companies.filter((c) => !c.parentId);
  const subs = companies.filter((c) => c.parentId);

  const selected = companies.find((c) => c.id === selectedCompanyId);
  const isMainSelected = !!selected && !selected.parentId;

  if (companies.length === 0) return null;

  return (
    <div className={cn("space-y-1.5", collapsed && "flex flex-col items-center")}>
      {!collapsed && (
        <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
          {t("shell.companyScope")}
        </p>
      )}
      <Select value={selectedCompanyId} onValueChange={setSelectedCompanyId}>
        <SelectTrigger
          aria-label={t("shell.companyScope")}
          title={collapsed ? t("shell.companyScope") : undefined}
          className={cn(
            "h-9 w-full gap-1.5 border-sidebar-border bg-sidebar-accent/60 text-sidebar-foreground hover:bg-sidebar-accent",
            collapsed && "w-11 justify-center px-0 [&>svg]:hidden"
          )}
        >
          {collapsed ? (
            <Building className="h-4 w-4 shrink-0 text-sidebar-foreground" aria-hidden />
          ) : (
            <>
              <Building2 className="h-4 w-4 shrink-0 text-primary" aria-hidden />
              <SelectValue />
            </>
          )}
        </SelectTrigger>
        <SelectContent className="max-h-72">
          <SelectItem value={SCOPE_ALL}>{t("shell.scopeAllCompanies")}</SelectItem>
          <SelectGroup>
            <SelectLabel>{t("shell.companyScope")}</SelectLabel>
            {roots.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                <span className="font-medium">{bi(c.name, c.nameMy)}</span>
              </SelectItem>
            ))}
            {subs.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                <span className="pl-2 text-muted-foreground">↳ {bi(c.name, c.nameMy)}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {!collapsed && selected && (
        <p className="px-1 text-[10px] leading-snug text-muted-foreground/70">
          {isMainSelected
            ? "Parent company — includes all child subsidiaries across all modules"
            : "Subsidiary — shows only this company's data (excludes parent)"}
        </p>
      )}
    </div>
  );
}
