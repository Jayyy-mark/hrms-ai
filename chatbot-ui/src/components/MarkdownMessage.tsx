"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";

/**
 * Claude-grade Markdown renderer with full GFM table support, clean typography,
 * styled lists, blockquotes, code blocks with copy button, and response copy action.
 */
export function MarkdownMessage({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);

  function copyAll() {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="group relative space-y-3 text-[15px] leading-7 text-[var(--text-primary)]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="font-serif-display mt-5 mb-2 text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="font-serif-display mt-4 mb-2 text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-3.5 mb-1.5 text-base font-semibold text-[var(--text-primary)]">
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="my-2 leading-7">{children}</p>,
          strong: ({ children }) => (
            <strong className="font-semibold text-[var(--text-primary)]">{children}</strong>
          ),
          ul: ({ children }) => (
            <ul className="my-2.5 ml-5 list-disc space-y-1.5 marker:text-[var(--accent)]">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="my-2.5 ml-5 list-decimal space-y-1.5 marker:font-medium marker:text-[var(--text-muted)]">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="pl-1 leading-7">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="my-3 rounded-r-xl border-l-3 border-[var(--accent)] bg-[var(--bg-sidebar)]/70 px-4 py-2.5 text-sm text-[var(--text-muted)]">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-4 border-[var(--border-subtle)]" />,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-2 hover:decoration-[var(--accent)]"
            >
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div className="my-4 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xs">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/80 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-[var(--border-subtle)]">{children}</tbody>
          ),
          tr: ({ children }) => (
            <tr className="transition-colors hover:bg-[var(--bg-sidebar)]/40">{children}</tr>
          ),
          th: ({ children }) => <th className="whitespace-nowrap px-3.5 py-2.5 font-semibold">{children}</th>,
          td: ({ children }) => <td className="px-3.5 py-2.5 align-top">{children}</td>,
          code: ({ className, children }) => {
            const isBlock = Boolean(className?.includes("language-"));
            if (!isBlock) {
              return (
                <code className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-1.5 py-0.5 font-mono text-[13px] text-[var(--text-primary)]">
                  {children}
                </code>
              );
            }
            return (
              <pre className="my-3 overflow-x-auto rounded-xl bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-100">
                <code>{children}</code>
              </pre>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>

      {/* Subtle Copy Response button */}
      <div className="flex items-center justify-start pt-1 opacity-0 transition-opacity group-hover:opacity-100">
        <button
          type="button"
          onClick={copyAll}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-sidebar)] hover:text-[var(--text-primary)]"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}
