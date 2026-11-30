import { Card, CardContent } from "@/components/ui/card";
import type { LucideIcon } from "lucide-react";

type StatCardProps = {
  label: string;
  value: string;
  sub?: string;
  icon: LucideIcon;
};

/**
 * Presentational stat card for the dashboard overview.
 * Humanline style: tinted icon chip, big ink number, muted sub-line.
 * Server-compatible (no hooks / no client directive needed).
 */
export function StatCard({ label, value, sub, icon: Icon }: StatCardProps) {
  return (
    <Card className="glass-card h-full min-w-0 border-0 transition-all hover:-translate-y-0.5 hover:shadow-lg">
      <CardContent className="min-w-0 space-y-3 p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="min-w-0 truncate text-sm font-medium text-muted-foreground">{label}</p>
        </div>
        <p className="text-3xl font-semibold tracking-tight text-foreground">{value}</p>
        {sub ? <p className="text-xs text-muted-foreground">{sub}</p> : null}
      </CardContent>
    </Card>
  );
}
