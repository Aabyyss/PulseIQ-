import { useCallback, useEffect, useState } from "react";
import { usePageMeta } from "@/lib/usePageMeta";
import {
  AlertCircle,
  Bot,
  Check,
  History as HistoryIcon,
  KeyRound,
  LoaderCircle,
  LogOut,
  MonitorSmartphone,
  Save,
  ShieldCheck
} from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { authFetch, replaceToken } from "@/lib/authSession";
import { cn } from "@/lib/utils";

type Session = {
  id: string;
  created_at: string;
  expires_at: string;
  current: boolean;
};

type AuditEntry = {
  action: string;
  detail: string;
  created_at: string;
};

type AiKeyInfo = {
  configured: boolean;
  source: string;
  hint: string;
};

type AiSettings = {
  provider: "auto" | "local" | "ollama" | "gemini" | "openai";
  effective_provider: string;
  model: string;
  base_url: string;
  keys: Record<string, AiKeyInfo>;
};

const PROVIDER_OPTIONS: { value: AiSettings["provider"]; label: string }[] = [
  { value: "auto", label: "Automatic — Ollama first, then a saved key, then the built-in engine" },
  { value: "local", label: "Built-in engine only — offline, no model" },
  { value: "ollama", label: "Ollama on this computer" },
  { value: "gemini", label: "Google Gemini" },
  { value: "openai", label: "OpenAI-compatible cloud API" }
];

const EFFECTIVE_LABELS: Record<string, string> = {
  local: "Built-in engine",
  ollama: "Ollama",
  gemini: "Google Gemini",
  openai: "OpenAI-compatible cloud model"
};

async function getJSON<T>(url: string, fallback: T): Promise<T> {
  try {
    const response = await authFetch(url);
    if (!response.ok) return fallback;
    return (await response.json()) as T;
  } catch {
    return fallback;
  }
}

const ACTION_LABELS: Record<string, string> = {
  "account.created": "Account created",
  "auth.login": "Signed in",
  "auth.logout": "Signed out",
  "auth.password_changed": "Password changed",
  "auth.session_revoked": "A session was revoked",
  "auth.others_revoked": "Other sessions revoked"
};

function formatStamp(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString(undefined, {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit"
      });
}

export function SecurityPage() {
  usePageMeta(
    "Security",
    "Sessions, password changes and the privacy audit log for your PulseIQ account."
  );

  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [audit, setAudit] = useState<AuditEntry[] | null>(null);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwOk, setPwOk] = useState(false);

  // AI engine: which provider reasons over the visit, and its key. The key is
  // written to the server's own data folder and never sent back to the browser.
  const [ai, setAi] = useState<AiSettings | null>(null);
  const [provider, setProvider] = useState<AiSettings["provider"]>("auto");
  const [aiModel, setAiModel] = useState("");
  const [aiBaseUrl, setAiBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiSaved, setAiSaved] = useState("");

  const applyAi = useCallback((next: AiSettings) => {
    setAi(next);
    setProvider(next.provider);
    setAiModel(next.model);
    setAiBaseUrl(next.base_url);
  }, []);

  useEffect(() => {
    void getJSON<AiSettings | null>("/api/settings/ai", null).then((next) => {
      if (next) applyAi(next);
    });
  }, [applyAi]);

  async function saveAi(keyAction: "keep" | "clear" = "keep") {
    if (keyAction === "clear" && !window.confirm("Remove the saved API key for this provider?")) return;
    setAiBusy(true);
    setAiError("");
    setAiSaved("");
    try {
      const response = await authFetch("/api/settings/ai", {
        method: "PUT",
        body: JSON.stringify({
          provider,
          model: aiModel.trim(),
          base_url: aiBaseUrl.trim(),
          api_key: keyAction === "keep" ? apiKey.trim() || undefined : undefined,
          clear_key: keyAction === "clear"
        })
      });
      const payload = (await response.json().catch(() => null)) as (AiSettings & { detail?: string }) | null;
      if (!response.ok || !payload) {
        setAiError(payload?.detail ?? "Could not save the AI settings.");
        return;
      }
      applyAi(payload);
      setApiKey("");
      setAiSaved(
        keyAction === "clear"
          ? "Key removed."
          : `Saved. The active engine is now ${EFFECTIVE_LABELS[payload.effective_provider] ?? payload.effective_provider}.`
      );
    } catch {
      setAiError("Could not reach the server.");
    } finally {
      setAiBusy(false);
    }
  }

  const keyedProvider = provider === "gemini" || provider === "openai" ? provider : null;
  const keyInfo = keyedProvider && ai ? ai.keys[keyedProvider] : null;

  const load = useCallback(async () => {
    const [s, a] = await Promise.all([
      getJSON<{ items: Session[] }>("/api/auth/sessions", { items: [] }),
      getJSON<{ items: AuditEntry[] }>("/api/auth/audit", { items: [] })
    ]);
    setSessions(s.items);
    setAudit(a.items);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleChangePassword(event: React.FormEvent) {
    event.preventDefault();
    setPwBusy(true);
    setPwError("");
    setPwOk(false);
    try {
      const response = await authFetch("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ current_password: currentPw, new_password: newPw })
      });
      if (response.status === 401) {
        setPwError("Current password is incorrect.");
        return;
      }
      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        setPwError(detail?.detail ?? "Could not change the password.");
        return;
      }
      // The backend rotated every token; adopt the fresh session token.
      const payload = (await response.json()) as { token?: string };
      if (payload.token) {
        try {
          replaceToken(payload.token);
        } catch {
          /* storage unavailable */
        }
      }
      setPwOk(true);
      setCurrentPw("");
      setNewPw("");
      await load();
    } finally {
      setPwBusy(false);
    }
  }

  async function revoke(id: string) {
    await authFetch(`/api/auth/sessions/${id}`, { method: "DELETE" });
    await load();
  }

  async function revokeOthers() {
    await authFetch("/api/auth/sessions/revoke-others", { method: "POST" });
    await load();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Settings"
        icon={ShieldCheck}
        title="Security"
        description="Your password, your active sessions, and the record of what happened in your account."
      />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <KeyRound className="h-4 w-4 text-accent" strokeWidth={1.75} />
              Change password
            </CardTitle>
          </CardHeader>
          <CardContent>
            {pwOk ? (
              <Alert className="mb-4">
                <Check />
                <AlertTitle>Password updated</AlertTitle>
                <AlertDescription>
                  All other sessions were signed out automatically.
                </AlertDescription>
              </Alert>
            ) : null}
            {pwError ? (
              <Alert variant="destructive" className="mb-4">
                <AlertCircle />
                <AlertTitle>Could not change the password</AlertTitle>
                <AlertDescription>{pwError}</AlertDescription>
              </Alert>
            ) : null}
            <form onSubmit={handleChangePassword} className="space-y-3">
              <Input
                type="password"
                required
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                placeholder="Current password"
                autoComplete="current-password"
              />
              <Input
                type="password"
                required
                minLength={8}
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="New password (at least 8 characters)"
                autoComplete="new-password"
              />
              <Button type="submit" size="sm" disabled={pwBusy}>
                {pwBusy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />}
                {pwBusy ? "Updating…" : "Update password"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <MonitorSmartphone className="h-4 w-4 text-accent" strokeWidth={1.75} />
              Active sessions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {sessions === null ? (
              <Skeleton className="h-20 w-full" />
            ) : sessions.length === 0 ? (
              <p className="text-xs text-faint">No active sessions.</p>
            ) : (
              <>
                <ul className="space-y-2">
                  {sessions.map((session) => (
                    <li
                      key={session.id}
                      className={cn(
                        "flex items-center gap-3 rounded-lg border px-3 py-2",
                        session.current ? "border-accent/40 bg-accent/5" : "border-line bg-inset/60"
                      )}
                    >
                      <span className="num flex-1 text-xs text-muted">…{session.id}</span>
                      {/* `text-faint` on the accent-tinted row measured 4.48:1 —
                          under AA once the tint is composited. `muted` holds 5.6:1. */}
                      <span className="text-2xs text-muted">since {formatStamp(session.created_at)}</span>
                      {session.current ? (
                        <span className="rounded border border-accent/40 bg-accent/10 px-1.5 py-px text-2xs font-medium text-accent-strong">
                          This device
                        </span>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => void revoke(session.id)}>
                          <LogOut className="h-3 w-3" strokeWidth={1.75} />
                          Revoke
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                {sessions.length > 1 ? (
                  <Button variant="outline" size="sm" onClick={() => void revokeOthers()}>
                    Sign out everywhere else
                  </Button>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Bot className="h-4 w-4 text-accent" strokeWidth={1.75} />
            AI engine
          </CardTitle>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Choose which model writes the interpretations, copilot plans and reports. The built-in engine always
            works offline; a local Ollama model or a cloud key raises the quality. Reports and notes stay on this
            server either way.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          {aiSaved ? (
            <Alert>
              <Check />
              <AlertTitle>AI settings saved</AlertTitle>
              <AlertDescription>{aiSaved}</AlertDescription>
            </Alert>
          ) : null}
          {aiError ? (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertTitle>Could not save the AI settings</AlertTitle>
              <AlertDescription>{aiError}</AlertDescription>
            </Alert>
          ) : null}
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void saveAi();
            }}
          >
            <label className="block space-y-1.5">
              <span className="label block">Provider</span>
              <select
                className="h-9 w-full rounded-lg border border-line bg-inset px-3 text-sm text-fg hover:border-line2 focus:border-accent/45"
                value={provider}
                onChange={(e) => setProvider(e.target.value as AiSettings["provider"])}
                aria-label="AI provider"
              >
                {PROVIDER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <span className="block text-2xs text-faint">
                Active engine right now:{" "}
                {ai ? EFFECTIVE_LABELS[ai.effective_provider] ?? ai.effective_provider : "checking…"}
              </span>
            </label>

            {keyedProvider ? (
              <>
                <label className="block space-y-1.5">
                  <span className="label block">
                    {keyedProvider === "gemini" ? "Gemini API key" : "API key"}
                  </span>
                  <Input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={keyInfo?.configured ? "Leave blank to keep the saved key" : "Paste the API key"}
                    autoComplete="off"
                    aria-label="AI provider API key"
                  />
                  <span className="block text-2xs text-faint">
                    {keyInfo?.configured
                      ? keyInfo.source === "environment"
                        ? "A key is set in the server environment."
                        : `A key is saved on this server (${keyInfo.hint || "set"}).`
                      : "No key is set yet."}{" "}
                    Saved keys stay on the server and are never sent back to the browser.
                  </span>
                </label>
                {keyInfo?.source === "saved" ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={aiBusy}
                    onClick={() => void saveAi("clear")}
                  >
                    Remove saved key
                  </Button>
                ) : null}
              </>
            ) : null}

            {provider === "ollama" || keyedProvider ? (
              <label className="block space-y-1.5">
                <span className="label block">Model</span>
                <Input
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value)}
                  placeholder={
                    provider === "gemini"
                      ? "gemini-2.0-flash"
                      : provider === "openai"
                        ? "gpt-4o-mini"
                        : "llama3.2"
                  }
                  aria-label="Model name"
                />
              </label>
            ) : null}

            {provider === "openai" ? (
              <label className="block space-y-1.5">
                <span className="label block">Base URL</span>
                <Input
                  value={aiBaseUrl}
                  onChange={(e) => setAiBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                  aria-label="OpenAI-compatible base URL"
                />
                <span className="block text-2xs text-faint">
                  Any OpenAI-compatible endpoint works: OpenAI, OpenRouter, Groq, or a hospital gateway. It must use
                  https:// (http://localhost is allowed for a local server).
                </span>
              </label>
            ) : null}

            <Button type="submit" size="sm" disabled={aiBusy}>
              {aiBusy ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              {aiBusy ? "Saving…" : "Save AI settings"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <HistoryIcon className="h-4 w-4 text-accent" strokeWidth={1.75} />
            Recent activity
          </CardTitle>
        </CardHeader>
        <CardContent>
          {audit === null ? (
            <Skeleton className="h-24 w-full" />
          ) : audit.length === 0 ? (
            <p className="text-xs text-faint">
              Nothing recorded yet. Sign-ins, sign-outs and password changes appear here.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {audit.map((entry, index) => (
                <li key={index} className="flex items-center gap-3 text-xs">
                  <span className="w-44 shrink-0 text-faint">{formatStamp(entry.created_at)}</span>
                  <span className="font-medium text-fg">{ACTION_LABELS[entry.action] ?? entry.action}</span>
                  {entry.detail ? <span className="truncate text-faint">{entry.detail}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
