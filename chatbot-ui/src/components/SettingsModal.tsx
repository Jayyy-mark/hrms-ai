"use client";

import { useState } from "react";
import {
  Check,
  Cloud,
  Code2,
  Copy,
  Cpu,
  Database,
  Globe,
  Loader2,
  Palette,
  RefreshCw,
  Save,
  X,
} from "lucide-react";

export type AiConfigState = {
  mode: "online" | "offline";
  provider: "openai" | "gemini" | "anthropic" | "custom";
  llm_base_url: string;
  llm_model: string;
  embedding_base_url: string;
  embedding_model: string;
  api_key: string;
  has_api_key?: boolean;
  web_search_enabled: boolean;
  web_search_mode: "provider_native" | "duckduckgo" | "searxng" | "disabled";
  searxng_url: string;
  max_searches_per_turn: number;
  default_weather_city: string;
  assistant_name: string;
  assistant_logo_url: string;
  welcome_greeting: string;
  theme_preset: string;
};

const THEME_OPTIONS = [
  { id: "claude-warm", label: "Claude Warm", swatch: "#C96442" },
  { id: "dark-slate", label: "Dark Slate", swatch: "#21242B" },
  { id: "ocean", label: "Ocean", swatch: "#0F6CBD" },
  { id: "gold", label: "HRMS Gold", swatch: "#B8860B" },
  { id: "rose", label: "Rose", swatch: "#C0266A" },
];

const LOCAL_SNIPPETS = {
  ollama: `# 1. Install Ollama (https://ollama.com) & pull LLM + Embedding models:
ollama pull llama3.1:8b
ollama pull nomic-embed-text
ollama serve

# 2. Configure Chatbot Offline URLs:
# LLM Base URL:       http://host.docker.internal:11434/v1   (or http://localhost:11434/v1)
# LLM Model:          llama3.1:8b
# Embedding Base URL: http://host.docker.internal:11434/v1
# Embedding Model:    nomic-embed-text`,

  vllm: `# Serve an OpenAI-compatible local LLM + Embedding server with vLLM:
# Terminal 1 — LLM (port 8001):
vllm serve Qwen/Qwen2.5-7B-Instruct --host 0.0.0.0 --port 8001

# Terminal 2 — Embeddings for Qdrant RAG (port 8002):
vllm serve BAAI/bge-m3 --task embed --host 0.0.0.0 --port 8002

# Configure Chatbot Offline URLs:
# LLM Base URL:       http://localhost:8001/v1  (Model: Qwen/Qwen2.5-7B-Instruct)
# Embedding Base URL: http://localhost:8002/v1  (Model: BAAI/bge-m3)`,

  python: `# Local Python FastAPI loader (HuggingFace Transformers + SentenceTransformers)
# pip install fastapi uvicorn transformers torch sentence-transformers
from fastapi import FastAPI
from pydantic import BaseModel
from sentence_transformers import SentenceTransformer
from transformers import pipeline

app = FastAPI()
llm = pipeline("text-generation", model="Qwen/Qwen2.5-3B-Instruct", device_map="auto")
embedder = SentenceTransformer("BAAI/bge-small-en-v1.5")

class ChatReq(BaseModel):
    model: str
    messages: list[dict]

class EmbedReq(BaseModel):
    model: str
    input: list[str] | str

@app.post("/v1/chat/completions")
def chat(req: ChatReq):
    out = llm(req.messages, max_new_tokens=512)[0]["generated_text"][-1]["content"]
    return {"choices": [{"message": {"role": "assistant", "content": out}}]}

@app.post("/v1/embeddings")
def embed(req: EmbedReq):
    texts = [req.input] if isinstance(req.input, str) else req.input
    vecs = embedder.encode(texts).tolist()
    return {"data": [{"embedding": v, "index": i} for i, v in enumerate(vecs)]}

# Run: uvicorn local_ai_server:app --host 0.0.0.0 --port 8088
# Set LLM & Embedding Base URL: http://localhost:8088/v1`,
};

export function SettingsModal({
  open,
  onClose,
  config,
  token,
  selectedCompanyId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  config: AiConfigState;
  token: string;
  selectedCompanyId: string;
  onSaved: (next: AiConfigState) => void;
}) {
  const [tab, setTab] = useState<"branding" | "models" | "search" | "rag">("models");
  const [draft, setDraft] = useState<AiConfigState>(config);
  const [snippetTab, setSnippetTab] = useState<"ollama" | "vllm" | "python">("ollama");
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [syncingRag, setSyncingRag] = useState(false);
  const [ragResult, setRagResult] = useState<string | null>(null);

  if (!open) return null;

  const isNativeCapable =
    draft.mode === "online" && ["openai", "gemini", "anthropic"].includes(draft.provider);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch("/api/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(draft),
      });
      const data = await res.json();
      if (res.ok && data.config) {
        onSaved({ ...draft, ...data.config });
        onClose();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    try {
      // Save draft first so server tests current values
      await fetch("/api/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(draft),
      });
      const res = await fetch("/api/config/test", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      const llmMsg = data.llm?.ok ? `LLM OK (${data.llm.model})` : `LLM failed: ${data.llm?.error || "error"}`;
      const embMsg = data.embedding?.ok
        ? `Embeddings OK (${data.embedding.dimensions}d)`
        : `Embeddings failed: ${data.embedding?.error || "error"}`;
      setTestResult(`${llmMsg}  ·  ${embMsg}`);
    } finally {
      setTesting(false);
    }
  }

  async function handleRagSync() {
    setSyncingRag(true);
    setRagResult(null);
    try {
      const qs =
        selectedCompanyId && selectedCompanyId !== "__all__"
          ? `&company_id=${encodeURIComponent(selectedCompanyId)}`
          : "";
      const res = await fetch(`/api/config/test?action=rag_sync${qs}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        setRagResult(
          `Indexed ${data.indexed_files ?? 0} documents (${data.total_chunks ?? 0} chunks) into Qdrant.`
        );
      } else {
        setRagResult(data.detail || data.error || "RAG sync failed.");
      }
    } finally {
      setSyncingRag(false);
    }
  }

  function copySnippet() {
    navigator.clipboard.writeText(LOCAL_SNIPPETS[snippetTab]);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">AI Assistant Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-sidebar)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/60 px-6 py-2">
          {[
            { id: "models" as const, label: "AI Models", icon: Cpu },
            { id: "search" as const, label: "Web Search", icon: Globe },
            { id: "rag" as const, label: "Qdrant RAG", icon: Database },
            { id: "branding" as const, label: "Branding & Theme", icon: Palette },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6 text-sm">
          {tab === "models" && (
            <>
              {/* Online vs Offline Switch */}
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-1">
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, mode: "online" })}
                  className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium transition ${
                    draft.mode === "online"
                      ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  <Cloud className="h-3.5 w-3.5" />
                  Online (Cloud API)
                </button>
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, mode: "offline" })}
                  className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium transition ${
                    draft.mode === "offline"
                      ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  <Cpu className="h-3.5 w-3.5" />
                  Offline (Local Model URL)
                </button>
              </div>

              {draft.mode === "online" ? (
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Provider</label>
                    <select
                      value={draft.provider}
                      onChange={(e) =>
                        setDraft({ ...draft, provider: e.target.value as AiConfigState["provider"] })
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                    >
                      <option value="openai">OpenAI (Responses + Native Search)</option>
                      <option value="gemini">Google Gemini (Native Google Search)</option>
                      <option value="anthropic">Anthropic Claude (Native Web Search)</option>
                      <option value="custom">Custom OpenAI-Compatible API</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                      API Key {draft.has_api_key ? "(Saved — leave blank to keep)" : ""}
                    </label>
                    <input
                      type="password"
                      value={draft.api_key}
                      onChange={(e) => setDraft({ ...draft, api_key: e.target.value })}
                      placeholder={draft.has_api_key ? "••••••••••••••••" : "sk-... / AIza..."}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                      Base URL (optional for OpenAI/Gemini/Anthropic; required for Custom)
                    </label>
                    <input
                      value={draft.llm_base_url || ""}
                      onChange={(e) => setDraft({ ...draft, llm_base_url: e.target.value })}
                      placeholder="https://api.openai.com/v1"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">LLM Model Name</label>
                    <input
                      value={draft.llm_model}
                      onChange={(e) => setDraft({ ...draft, llm_model: e.target.value })}
                      placeholder="gpt-4o-mini / gemini-2.5-flash / claude-sonnet-4-5"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                      Embedding Model Name (RAG)
                    </label>
                    <input
                      value={draft.embedding_model}
                      onChange={(e) => setDraft({ ...draft, embedding_model: e.target.value })}
                      placeholder="text-embedding-3-small / models/text-embedding-004"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Local LLM Endpoint URL</label>
                      <input
                        value={draft.llm_base_url || ""}
                        onChange={(e) => setDraft({ ...draft, llm_base_url: e.target.value })}
                        placeholder="http://localhost:11434/v1"
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Local LLM Model Name</label>
                      <input
                        value={draft.llm_model}
                        onChange={(e) => setDraft({ ...draft, llm_model: e.target.value })}
                        placeholder="llama3.1:8b"
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                        Local Embedding Endpoint URL (RAG)
                      </label>
                      <input
                        value={draft.embedding_base_url || ""}
                        onChange={(e) => setDraft({ ...draft, embedding_base_url: e.target.value })}
                        placeholder="http://localhost:11434/v1"
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                        Local Embedding Model Name
                      </label>
                      <input
                        value={draft.embedding_model}
                        onChange={(e) => setDraft({ ...draft, embedding_model: e.target.value })}
                        placeholder="nomic-embed-text"
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  {/* Copyable Local Model Loader Code Snippets */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/70 p-3.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold">
                        <Code2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                        How to Load Local LLM & Embedding Server
                      </span>
                      <div className="flex items-center gap-1">
                        {(["ollama", "vllm", "python"] as const).map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setSnippetTab(k)}
                            className={`rounded-md px-2 py-0.5 text-[11px] font-medium uppercase ${
                              snippetTab === k
                                ? "bg-[var(--accent)] text-white"
                                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            {k}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={copySnippet}
                          className="ml-1 inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-0.5 text-[11px]"
                        >
                          {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                          {copied ? "Copied" : "Copy"}
                        </button>
                      </div>
                    </div>
                    <pre className="max-h-52 overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-zinc-100">
                      {LOCAL_SNIPPETS[snippetTab]}
                    </pre>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-sidebar)]"
                >
                  {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  Test LLM & Embedding Connection
                </button>
                {testResult && <span className="text-xs text-[var(--text-muted)]">{testResult}</span>}
              </div>
            </>
          )}

          {tab === "search" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3.5">
                <div>
                  <p className="font-medium">Enable Live Web Search & News</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {isNativeCapable
                      ? `Uses ${draft.provider.toUpperCase()} Provider-Native Server-Side Web Search with built-in citations.`
                      : "Uses fallback search (DuckDuckGo / SearXNG) when offline or custom model is active."}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={draft.web_search_enabled}
                  onChange={(e) => setDraft({ ...draft, web_search_enabled: e.target.checked })}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Search Strategy</label>
                  <select
                    value={draft.web_search_mode}
                    onChange={(e) =>
                      setDraft({ ...draft, web_search_mode: e.target.value as AiConfigState["web_search_mode"] })
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  >
                    <option value="provider_native">Provider-Native (OpenAI / Gemini / Anthropic)</option>
                    <option value="duckduckgo">DuckDuckGo Fallback (No Key)</option>
                    <option value="searxng">Self-Hosted SearXNG URL</option>
                    <option value="disabled">Disabled (Strict Air-Gapped)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Default Weather City</label>
                  <input
                    value={draft.default_weather_city}
                    onChange={(e) => setDraft({ ...draft, default_weather_city: e.target.value })}
                    placeholder="Yangon, Myanmar"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </div>
                {draft.web_search_mode === "searxng" && (
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">SearXNG HTTPS URL</label>
                    <input
                      value={draft.searxng_url || ""}
                      onChange={(e) => setDraft({ ...draft, searxng_url: e.target.value })}
                      placeholder="https://search.example.com"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "rag" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--border-subtle)] p-4">
                <p className="font-medium">Qdrant Vector Knowledge Base</p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Indexes PDF, DOCX, TXT, and CSV documents stored in MinIO into Qdrant with strict server-side company isolation.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleRagSync}
                    disabled={syncingRag}
                    className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {syncingRag ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Database className="h-3.5 w-3.5" />}
                    Sync HRMS Documents to Qdrant
                  </button>
                  {ragResult && <span className="text-xs text-[var(--text-muted)]">{ragResult}</span>}
                </div>
              </div>
            </div>
          )}

          {tab === "branding" && (
            <div className="space-y-4">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Assistant Name</label>
                  <input
                    value={draft.assistant_name}
                    onChange={(e) => setDraft({ ...draft, assistant_name: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Custom Logo URL</label>
                  <input
                    value={draft.assistant_logo_url || ""}
                    onChange={(e) => setDraft({ ...draft, assistant_logo_url: e.target.value })}
                    placeholder="/api/files/public/..."
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Welcome Greeting</label>
                  <input
                    value={draft.welcome_greeting || ""}
                    onChange={(e) => setDraft({ ...draft, welcome_greeting: e.target.value })}
                    placeholder="Welcome, Jason"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">Theme Style</label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {THEME_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setDraft({ ...draft, theme_preset: t.id });
                        document.documentElement.dataset.theme = t.id;
                      }}
                      className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-xs transition ${
                        draft.theme_preset === t.id
                          ? "border-[var(--accent)] ring-1 ring-[var(--accent)]"
                          : "border-[var(--border-subtle)]"
                      }`}
                    >
                      <span className="h-5 w-5 rounded-full" style={{ background: t.swatch }} />
                      <span className="font-medium">{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Changes
          </button>
        </div>
      </div>
    </div>
  );
}
