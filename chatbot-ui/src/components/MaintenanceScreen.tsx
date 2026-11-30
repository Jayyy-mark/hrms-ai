"use client";

import { ArrowLeft, RefreshCw, ShieldAlert, Wrench } from "lucide-react";

export function MaintenanceScreen({
  message,
  siteName,
  onRetry,
  retrying,
}: {
  message: string;
  siteName: string;
  onRetry: () => void;
  retrying: boolean;
}) {
  const hrmsUrl = process.env.NEXT_PUBLIC_HRMS_URL || "http://localhost:3000";

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] px-4">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 text-center shadow-sm">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
          <Wrench className="h-8 w-8" />
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-700 dark:text-amber-300">
          <ShieldAlert className="h-3.5 w-3.5" />
          Scheduled Maintenance
        </span>

        <h1 className="font-serif-display mt-4 text-2xl font-medium text-[var(--text-primary)]">
          AI Assistant Unavailable
        </h1>

        <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-muted)]">{message}</p>

        <p className="mt-4 text-xs text-[var(--text-muted)]">
          Core <strong className="text-[var(--text-primary)]">{siteName}</strong> services remain unaffected.
          Super Admins can re-enable the AI Assistant under <em>Settings → AI / MCP</em>.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onRetry}
            disabled={retrying}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition hover:opacity-85 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${retrying ? "animate-spin" : ""}`} />
            Check Status
          </button>
          <a
            href={hrmsUrl}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition hover:opacity-90"
          >
            <ArrowLeft className="h-4 w-4" />
            Return to HRMS
          </a>
        </div>
      </div>
    </div>
  );
}
