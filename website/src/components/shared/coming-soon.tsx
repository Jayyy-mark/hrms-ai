import { Card, CardContent } from "@/components/ui/card";
import { Construction } from "lucide-react";

export function ComingSoon({
  title,
  description,
  phase = "Phase 4",
}: {
  title: string;
  description: string;
  phase?: string;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Card className="glass-card border-0">
        <CardContent className="flex flex-col items-center justify-center py-16 text-center">
          <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
            <Construction className="h-7 w-7" />
          </span>
          <p className="text-lg font-semibold">{title} module is scheduled for {phase}</p>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            This module is part of the next delivery milestone. The database models are already in place — the
            interface will follow shortly.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
