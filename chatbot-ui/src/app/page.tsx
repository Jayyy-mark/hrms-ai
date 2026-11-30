"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Building2,
  Check,
  CloudSun,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  LogOut,
  MessageSquare,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { MaintenanceScreen } from "@/components/MaintenanceScreen";
import { MarkdownMessage } from "@/components/MarkdownMessage";
import { SettingsModal, type AiConfigState } from "@/components/SettingsModal";
import { ToolActivityStrip, type ToolEventItem } from "@/components/ToolActivityStrip";

type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: string;
};

type CompanyItem = {
  id: string;
  name: string;
  parentId: string | null;
};

type WebCitation = { title: string; url: string; domain: string; snippet?: string };
type RagCitation = { document_id: string; title: string; page: number; score: number };
type HitlAction = {
  actionId: string;
  toolName: string;
  label: string;
  summary: string;
  args: Record<string, unknown>;
  resolved?: "approved" | "cancelled";
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  tools?: ToolEventItem[];
  webCitations?: WebCitation[];
  ragCitations?: RagCitation[];
  hitl?: HitlAction;
};

type ChatSession = {
  id: string;
  title: string;
  messages: ChatMessage[];
};

const DEFAULT_CONFIG: AiConfigState = {
  mode: "online",
  provider: "gemini",
  llm_base_url: "",
  llm_model: "gemini-3.5-flash-lite",
  embedding_base_url: "",
  embedding_model: "gemini-embedding-2",
  api_key: "",
  web_search_enabled: true,
  web_search_mode: "provider_native",
  searxng_url: "",
  max_searches_per_turn: 4,
  default_weather_city: "Yangon, Myanmar",
  assistant_name: "HRMS Assistant",
  assistant_logo_url: "",
  welcome_greeting: "",
  theme_preset: "claude-warm",
};

const STARTER_CHIPS = [
  { label: "HR Overview", prompt: "Give me today's HR dashboard overview and pending leaves.", icon: Users },
  { label: "Analyze Policy", prompt: "Search our HR policy documents for leave and attendance rules.", icon: FileText },
  { label: "Today's Weather", prompt: "What is the current weather and forecast in Yangon today?", icon: CloudSun },
  { label: "Latest News", prompt: "What are the latest HR and technology news headlines today?", icon: Newspaper },
  { label: "Ask Anything", prompt: "Hello! What can you help me with today?", icon: Sparkles },
];

export default function ChatbotHome() {
  const [statusLoading, setStatusLoading] = useState(true);
  const [mcpStatus, setMcpStatus] = useState<{
    enabled: boolean;
    maintenanceMessage: string;
    siteName: string;
  }>({ enabled: true, maintenanceMessage: "", siteName: "HRMS Pro" });

  const [token, setToken] = useState<string>("");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginErr, setLoginErr] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [config, setConfig] = useState<AiConfigState>(DEFAULT_CONFIG);
  const [companies, setCompanies] = useState<CompanyItem[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>("__all__");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  const [sessions, setSessions] = useState<ChatSession[]>([{ id: "init", title: "New chat", messages: [] }]);
  const [activeSessionId, setActiveSessionId] = useState("init");
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<"auto" | "chat_web" | "hr_tools" | "doc_rag">("auto");
  const [streaming, setStreaming] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const checkStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      const data = await res.json();
      setMcpStatus({
        enabled: Boolean(data.enabled),
        maintenanceMessage:
          data.maintenanceMessage || "The HR AI Assistant is currently undergoing maintenance.",
        siteName: data.siteName || "HRMS Pro",
      });
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkStatus();
    const savedToken = localStorage.getItem("hrms_ai_token") || "";
    const savedUser = localStorage.getItem("hrms_ai_user");
    if (savedToken && savedUser) {
      try {
        setToken(savedToken);
        setUser(JSON.parse(savedUser) as AuthUser);
      } catch {
        // ignore
      }
    }
  }, [checkStatus]);

  useEffect(() => {
    if (!token || !mcpStatus.enabled) return;
    fetch("/api/config", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.config) {
          setConfig((prev) => ({ ...prev, ...d.config }));
          document.documentElement.dataset.theme = d.config.theme_preset || "claude-warm";
        }
      })
      .catch(() => {});

    fetch("/api/companies", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.companies)) setCompanies(d.companies);
      })
      .catch(() => {});
  }, [token, mcpStatus.enabled]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeSession?.messages.length, streaming]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoggingIn(true);
    setLoginErr(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginErr(data.error || "Sign in failed.");
        return;
      }
      setToken(data.token);
      setUser(data.user);
      localStorage.setItem("hrms_ai_token", data.token);
      localStorage.setItem("hrms_ai_user", JSON.stringify(data.user));
    } finally {
      setLoggingIn(false);
    }
  }

  function handleLogout() {
    setToken("");
    setUser(null);
    localStorage.removeItem("hrms_ai_token");
    localStorage.removeItem("hrms_ai_user");
  }

  function createNewChat() {
    const id = `chat-${Date.now()}`;
    setSessions((prev) => [{ id, title: "New chat", messages: [] }, ...prev]);
    setActiveSessionId(id);
  }

  async function sendMessage(overrideText?: string) {
    const text = (overrideText ?? input).trim();
    if (!text || streaming || !token) return;
    setInput("");
    setStreaming(true);

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", content: text };
    const assistantId = `a-${Date.now() + 1}`;
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      tools: [],
      webCitations: [],
      ragCitations: [],
    };

    const currentHistory = activeSession.messages.map((m) => ({ role: m.role, content: m.content }));

    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              title: s.messages.length === 0 ? text.slice(0, 34) : s.title,
              messages: [...s.messages, userMsg, assistantMsg],
            }
          : s
      )
    );

    const patchAssistant = (updater: (m: ChatMessage) => ChatMessage) => {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? { ...s, messages: s.messages.map((m) => (m.id === assistantId ? updater(m) : m)) }
            : s
        )
      );
    };

    try {
      const res = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          message: text,
          history: currentHistory,
          mode,
          company_id: selectedCompanyId,
        }),
      });

      if (res.status === 503) {
        await checkStatus();
        return;
      }

      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: "Chat request failed." }));
        patchAssistant((m) => ({ ...m, content: err.error || "Unable to complete request." }));
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() ?? "";

        for (const chunk of lines) {
          const line = chunk.trim();
          if (!line.startsWith("data:")) continue;
          const ev = JSON.parse(line.slice(5).trim());

          if (ev.type === "tool_event") {
            patchAssistant((m) => {
              const existing = m.tools ?? [];
              const idx = existing.findIndex((t) => t.id === ev.id);
              const item: ToolEventItem = {
                id: ev.id,
                name: ev.name,
                label: ev.label,
                status: ev.status,
                summary: ev.summary,
              };
              const next = idx >= 0 ? existing.map((t, i) => (i === idx ? item : t)) : [...existing, item];
              return { ...m, tools: next };
            });
          } else if (ev.type === "token") {
            patchAssistant((m) => ({ ...m, content: m.content + String(ev.content || "") }));
          } else if (ev.type === "web_citations") {
            patchAssistant((m) => ({ ...m, webCitations: ev.citations ?? [] }));
          } else if (ev.type === "rag_citations") {
            patchAssistant((m) => ({ ...m, ragCitations: ev.citations ?? [] }));
          } else if (ev.type === "hitl_confirm") {
            patchAssistant((m) => ({ ...m, hitl: ev }));
          }
        }
      }
    } catch {
      patchAssistant((m) => ({
        ...m,
        content: "Connection to AI server interrupted. Please check that `mcp-server` is running.",
      }));
    } finally {
      setStreaming(false);
    }
  }

  async function handleHitl(msgId: string, hitl: HitlAction, approve: boolean) {
    if (!approve) {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? {
                ...s,
                messages: s.messages.map((m) =>
                  m.id === msgId ? { ...m, hitl: { ...hitl, resolved: "cancelled" } } : m
                ),
              }
            : s
        )
      );
      return;
    }

    const res = await fetch("/api/chat/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        tool_name: hitl.toolName,
        args: hitl.args,
        company_id: selectedCompanyId,
      }),
    });
    const ok = res.ok;
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              messages: s.messages.map((m) =>
                m.id === msgId
                  ? {
                      ...m,
                      hitl: { ...hitl, resolved: ok ? "approved" : "cancelled" },
                      content: ok
                        ? `${m.content}\n\n✅ Action executed and audited in HRMS.`
                        : `${m.content}\n\n⚠️ Action could not be completed.`,
                    }
                  : m
              ),
            }
          : s
      )
    );
  }

  if (statusLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)]">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
      </div>
    );
  }

  if (!mcpStatus.enabled) {
    return (
      <MaintenanceScreen
        message={mcpStatus.maintenanceMessage}
        siteName={mcpStatus.siteName}
        onRetry={checkStatus}
        retrying={statusLoading}
      />
    );
  }

  // Admin / Super Admin Sign-In Gate
  if (!token || !user) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-7 shadow-sm"
        >
          <div className="mb-5 flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-serif-display text-lg font-medium">{config.assistant_name}</h1>
              <p className="text-xs text-[var(--text-muted)]">Admin & Super Admin Access Only</p>
            </div>
          </div>

          {loginErr && (
            <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {loginErr}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">HRMS Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="superadmin@hrms.local"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loggingIn}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {loggingIn ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Sign In with HRMS
            </button>
          </div>
        </form>
      </div>
    );
  }

  const filteredSessions = sessions.filter((s) =>
    s.title.toLowerCase().includes(searchTerm.trim().toLowerCase())
  );

  return (
    <div className="flex h-dvh overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Claude-Style Left Sidebar */}
      {sidebarOpen && (
        <aside className="flex w-64 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
          <div className="flex items-center justify-between px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-2">
              {config.assistant_logo_url ? (
                <img src={config.assistant_logo_url} alt="Logo" className="h-6 w-6 rounded-md object-contain" />
              ) : (
                <Sparkles className="h-5 w-5 shrink-0 text-[var(--accent)]" />
              )}
              <span className="font-serif-display truncate text-base font-medium">{config.assistant_name}</span>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-card)]"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-1.5 px-3">
            <button
              type="button"
              onClick={createNewChat}
              className="flex w-full items-center gap-2 rounded-xl bg-[var(--bg-card)] px-3 py-2 text-sm font-medium shadow-2xs transition hover:opacity-90"
            >
              <Plus className="h-4 w-4 text-[var(--accent)]" />
              New chat
            </button>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search chats..."
                className="w-full rounded-lg border border-transparent bg-transparent py-1.5 pl-8 pr-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-subtle)] focus:bg-[var(--bg-card)] focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-4 flex-1 overflow-y-auto px-3">
            <p className="mb-1.5 px-2 text-[11px] font-medium text-[var(--text-muted)]">Chats</p>
            <div className="space-y-0.5">
              {filteredSessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveSessionId(s.id)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                    s.id === activeSession.id
                      ? "bg-[var(--bg-card)] font-medium text-[var(--text-primary)] shadow-2xs"
                      : "text-[var(--text-muted)] hover:bg-[var(--bg-card)]/60"
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-60" />
                  <span className="truncate">{s.title}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Bottom User & Settings Bar */}
          <div className="border-t border-[var(--border-subtle)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-semibold text-white">
                  {user.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium">{user.name}</p>
                  <p className="truncate text-[10px] text-[var(--text-muted)]">{user.role}</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]"
                  title="Settings"
                >
                  <Settings className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-card)] hover:text-red-600"
                  title="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Minimal Top Bar */}
        <header className="flex h-12 shrink-0 items-center justify-between px-4">
          <div className="flex items-center gap-2">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-sidebar)]"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}
            {user.role === "SUPER_ADMIN" && companies.length > 0 && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1 text-xs">
                <Building2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                <select
                  value={selectedCompanyId}
                  onChange={(e) => setSelectedCompanyId(e.target.value)}
                  className="bg-transparent text-xs font-medium focus:outline-none"
                >
                  <option value="__all__">All companies</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parentId ? `↳ ${c.name}` : c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {config.mode === "offline" ? "Local" : config.provider} · {config.llm_model}
          </button>
        </header>

        {/* Conversation Area */}
        <div className="flex-1 overflow-y-auto px-4">
          {activeSession.messages.length === 0 ? (
            <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center pb-12">
              <div className="mb-6 flex items-center gap-3">
                <Sparkles className="h-8 w-8 text-[var(--accent)]" />
                <h1 className="font-serif-display text-3xl font-normal text-[var(--text-primary)]">
                  {config.welcome_greeting || `Welcome, ${user.name.split(" ")[0]}`}
                </h1>
              </div>

              {/* Centered Floating Composer */}
              <div className="w-full">
                <Composer
                  input={input}
                  setInput={setInput}
                  mode={mode}
                  setMode={setMode}
                  streaming={streaming}
                  modelLabel={config.llm_model}
                  onSend={() => sendMessage()}
                />
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {STARTER_CHIPS.map((chip) => {
                    const Icon = chip.icon;
                    return (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => sendMessage(chip.prompt)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-muted)] transition hover:border-[var(--accent)]/40 hover:text-[var(--text-primary)]"
                      >
                        <Icon className="h-3.5 w-3.5 text-[var(--accent)]" />
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-6 py-6">
              {activeSession.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={msg.role === "user" ? "flex justify-end" : "flex justify-start"}
                >
                  {msg.role === "user" ? (
                    <div className="max-w-[80%] rounded-2xl bg-[var(--bg-sidebar)] px-4 py-2.5 text-sm leading-relaxed text-[var(--text-primary)]">
                      {msg.content}
                    </div>
                  ) : (
                    <div className="w-full max-w-full">
                      {/* Minimal, clean collapsible tool-usage strip */}
                      {msg.tools && msg.tools.length > 0 && <ToolActivityStrip tools={msg.tools} />}

                      {/* HITL Approval Card for Write Tools */}
                      {msg.hitl && (
                        <div className="mb-3 rounded-xl border border-amber-500/35 bg-amber-500/5 p-3.5">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-xs font-semibold text-[var(--text-primary)]">
                                Confirmation Required: {msg.hitl.label}
                              </p>
                              <p className="mt-0.5 text-xs text-[var(--text-muted)]">{msg.hitl.summary}</p>
                            </div>
                            {!msg.hitl.resolved ? (
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleHitl(msg.id, msg.hitl!, false)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium"
                                >
                                  <X className="h-3 w-3" /> Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleHitl(msg.id, msg.hitl!, true)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-white"
                                >
                                  <Check className="h-3 w-3" /> Approve
                                </button>
                              </div>
                            ) : (
                              <span className="rounded-full bg-[var(--bg-card)] px-2 py-0.5 text-[11px] font-medium capitalize text-[var(--text-muted)]">
                                {msg.hitl.resolved}
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Assistant Markdown Answer (Claude-grade GFM tables, lists & typography) */}
                      <div>
                        {msg.content ? (
                          <MarkdownMessage content={msg.content} />
                        ) : (
                          streaming && (
                            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Thinking…
                            </span>
                          )
                        )}
                      </div>

                      {/* Web Search Citations */}
                      {msg.webCitations && msg.webCitations.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {msg.webCitations.map((c, idx) => (
                            <a
                              key={`${c.url}-${idx}`}
                              href={c.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] text-[var(--text-muted)] transition hover:border-[var(--accent)]/50 hover:text-[var(--text-primary)]"
                            >
                              <Globe className="h-3 w-3 text-[var(--accent)]" />
                              <span className="max-w-[180px] truncate">{c.title || c.domain}</span>
                              <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                            </a>
                          ))}
                        </div>
                      )}

                      {/* Qdrant RAG Document Citations */}
                      {msg.ragCitations && msg.ragCitations.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {msg.ragCitations.map((c, idx) => (
                            <span
                              key={`${c.document_id}-${idx}`}
                              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2.5 py-1 text-[11px] text-[var(--text-muted)]"
                            >
                              <FileText className="h-3 w-3 text-[var(--accent)]" />
                              {c.title} · p.{c.page}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* Sticky Bottom Composer when chat is active */}
        {activeSession.messages.length > 0 && (
          <div className="mx-auto w-full max-w-3xl px-4 pb-4 pt-2">
            <Composer
              input={input}
              setInput={setInput}
              mode={mode}
              setMode={setMode}
              streaming={streaming}
              modelLabel={config.llm_model}
              onSend={() => sendMessage()}
            />
          </div>
        )}
      </div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={config}
        token={token}
        selectedCompanyId={selectedCompanyId}
        onSaved={(next) => {
          setConfig(next);
          document.documentElement.dataset.theme = next.theme_preset || "claude-warm";
        }}
      />
    </div>
  );
}

function Composer({
  input,
  setInput,
  mode,
  setMode,
  streaming,
  modelLabel,
  onSend,
}: {
  input: string;
  setInput: (v: string) => void;
  mode: "auto" | "chat_web" | "hr_tools" | "doc_rag";
  setMode: (m: "auto" | "chat_web" | "hr_tools" | "doc_rag") => void;
  streaming: boolean;
  modelLabel: string;
  onSend: () => void;
}) {
  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 shadow-xs transition focus-within:border-[var(--accent)]/50">
      <textarea
        rows={2}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            onSend();
          }
        }}
        placeholder="Ask about employees, payroll, policies, weather, news, or anything…"
        className="w-full resize-none bg-transparent px-1 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-0.5 rounded-lg bg-[var(--bg-sidebar)] p-0.5 text-[11px]">
          {(
            [
              { id: "auto", label: "Auto" },
              { id: "chat_web", label: "Chat & Web" },
              { id: "hr_tools", label: "HR Tools" },
              { id: "doc_rag", label: "Doc RAG" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                mode === m.id
                  ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden text-[11px] text-[var(--text-muted)] sm:inline">{modelLabel}</span>
          <button
            type="button"
            onClick={onSend}
            disabled={streaming || !input.trim()}
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-white transition hover:opacity-90 disabled:opacity-40"
            aria-label="Send message"
          >
            {streaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}
