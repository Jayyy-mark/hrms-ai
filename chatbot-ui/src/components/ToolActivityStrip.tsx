"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, Loader2, Sparkles } from "lucide-react";

export type ToolEventItem = {
  id: string;
  name: string;
  label: string;
  status: "running" | "done" | "error";
  summary?: string;
};

/**
 * Ultra-clean, minimal collapsible tool-usage strip (inspired by modern AI workspaces).
 * Stays quiet and compact: shows live running state, then collapses into a neat summary pill.
 */
export function ToolActivityStrip({ tools }: { tools: ToolEventItem[] }) {
  const isRunning = tools.some((t) => t.status === "running");
  const [expanded, setExpanded] = useState(false);

  if (tools.length === 0) return null;

  const isOpen = isRunning || expanded;
  const activeTool = tools.find((t) => t.status === "running");

  return (
    <div className="mb-2.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
      >
        {isRunning ? (
          <Loader2 className="h-3 w-3 animate-spin text-[var(--accent)]" />
        ) : (
          <Sparkles className="h-3 w-3 text-[var(--accent)]" />
        )}
        <span className="font-medium">
          {isRunning
            ? `${activeTool?.label ?? "Working"}…`
            : `Used ${tools.length} ${tools.length === 1 ? "tool" : "tools"}`}
        </span>
        {isOpen ? <ChevronDown className="h-3 w-3 opacity-70" /> : <ChevronRight className="h-3 w-3 opacity-70" />}
      </button>

      {isOpen && (
        <div className="mt-1.5 space-y-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/80 px-3 py-2">
          {tools.map((tool) => (
            <div key={tool.id} className="flex items-center justify-between gap-3 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                {tool.status === "running" ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent)]" />
                ) : tool.status === "error" ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                )}
                <span className="truncate font-medium text-[var(--text-primary)]">{tool.label}</span>
              </div>
              {tool.summary && (
                <span className="shrink-0 truncate text-[11px] text-[var(--text-muted)] max-w-[180px]">
                  {tool.summary}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
