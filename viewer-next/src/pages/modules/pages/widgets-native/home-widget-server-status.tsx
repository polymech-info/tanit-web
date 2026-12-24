import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import { Bell, Cable, Globe, Shield } from "lucide-react";
import { captionLocales, type LocalizedText } from "@pm/shared/markdown";
import {
  handleAppLinkClick,
  isProtocolUri,
  openUrlDefault,
} from "@pm/shared/web/externalUrl";
import { getServiceUrls, joinServiceUrl } from "@pm/shared/web/hostBridge";
import {
  DEFAULT_UPDATE_INTERVAL_MIN,
  usePixlwizCredit,
  updateIntervalMs,
} from "./home-widget-spending-shared";

const DEFAULT_STATUS_URL = "https://status.polymech.info/status.json";
const SEEN_KEY = "pm-home-status-seen-ids";

type ProbeState = "ok" | "down" | "unknown";
type NoticeKind = "info" | "warn" | "down";

type StatusProbe = {
  id: string;
  name: string;
  kind?: string;
  state?: string;
  ms?: number;
};

type StatusNotice = {
  id: string;
  at?: string | null;
  kind?: NoticeKind | string;
  href?: string;
  title?: Record<string, string> | string;
  body?: Record<string, string> | string;
};

type TextPart = { text: string; href?: string };

const LINK_RE = /\[([^\]]+)\]\(((?:https?:\/\/|tanit:\/\/)[^)\s]+)\)|((?:https?:\/\/|tanit:\/\/)[^\s<]+)/gi;

type StatusPayload = {
  ok?: boolean;
  status?: string;
  headline?: string;
  updated?: string;
  probes?: StatusProbe[];
  notifications?: StatusNotice[];
};

type ServiceRow = {
  key: "auth" | "gateway" | "cms";
  Icon: ComponentType<{ className?: string }>;
  probeIds: string[];
};

const SERVICES: ServiceRow[] = [
  { key: "auth", Icon: Shield, probeIds: ["fatal-auth-oidc"] },
  { key: "gateway", Icon: Cable, probeIds: ["fatal-llm-liveliness", "fatal-llm-readiness"] },
  { key: "cms", Icon: Globe, probeIds: ["fatal-cms-site"] },
];

const COPY: Record<string, Record<string, string>> = {
  en: {
    notices: "Notices",
    updated: "Updated",
    down: "down",
    noProbe: "no probe",
    auth: "Auth",
    gateway: "Gateway",
    cms: "CMS",
    expand: "Show notices",
    collapse: "Hide notices",
    spend: "Spend",
    spendOf: "spent of",
    credits: "credits",
    remaining: "remaining",
  },
  de: {
    notices: "Hinweise",
    updated: "Aktualisiert",
    down: "Störung",
    noProbe: "kein Probe",
    auth: "Auth",
    gateway: "Gateway",
    cms: "CMS",
    expand: "Hinweise anzeigen",
    collapse: "Hinweise ausblenden",
    spend: "Verbrauch",
    spendOf: "ausgegeben von",
    credits: "Guthaben",
    remaining: "verbleibend",
  },
};

interface Props {
  title?: string;
  statusUrl?: string;
  updateIntervalMin?: number;
  isEditMode?: boolean;
}

function locKeys(): string[] {
  const nav = typeof navigator !== "undefined" ? navigator.language : undefined;
  return captionLocales(undefined, [
    typeof window !== "undefined"
      ? (window as Window & { SYSTEM_CONTEXT?: { language?: { displayLanguage?: string } } })
          .SYSTEM_CONTEXT?.language?.displayLanguage
      : undefined,
    nav,
    "en",
  ]);
}

function t(key: string): string {
  for (const lang of locKeys()) {
    const hit = COPY[lang]?.[key];
    if (hit) return hit;
  }
  return COPY.en[key] ?? key;
}

function asLocalized(raw: Record<string, string> | string | undefined): LocalizedText | undefined {
  if (!raw) return undefined;
  if (typeof raw === "string") return { defaultValue: raw, variants: {} };
  const variants: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value?.trim()) variants[key.toLowerCase().replace(/_/g, "-")] = value.trim();
  }
  return {
    defaultValue: variants.en || Object.values(variants)[0],
    variants,
  };
}

function locText(raw: Record<string, string> | string | undefined): string {
  const text = asLocalized(raw);
  if (!text) return "";
  for (const key of locKeys()) {
    const hit = text.variants[key]?.trim();
    if (hit) return hit;
  }
  return text.defaultValue?.trim() || "";
}

function safeHttp(url: string): string | undefined {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.href;
  } catch {
    /* ignore */
  }
  return undefined;
}

function safeNoticeHref(url: string): string | undefined {
  const trimmed = url.trim();
  if (isProtocolUri(trimmed)) return trimmed;
  return safeHttp(trimmed);
}

function noticeParts(input: string): TextPart[] {
  const parts: TextPart[] = [];
  const re = new RegExp(LINK_RE.source, "gi");
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(input))) {
    if (match.index > last) parts.push({ text: input.slice(last, match.index) });
    if (match[1] && match[2]) {
      const href = safeNoticeHref(match[2]);
      parts.push(href ? { text: match[1], href } : { text: match[0] });
    } else {
      const raw = (match[3] || "").replace(/[.,);]+$/, "");
      const href = safeNoticeHref(raw);
      parts.push(href ? { text: raw, href } : { text: match[0] });
    }
    last = match.index + match[0].length;
  }
  if (last < input.length) parts.push({ text: input.slice(last) });
  return parts.length ? parts : [{ text: input }];
}

function NoticeLink({ href, children, className }: { href: string; children: string; className?: string }) {
  const protocol = isProtocolUri(href);
  return (
    <a
      href={href}
      target={protocol ? undefined : "_blank"}
      rel={protocol ? undefined : "noopener noreferrer"}
      className={className ?? "underline decoration-slate-400/80 underline-offset-2 hover:text-sky-700 dark:hover:text-sky-300"}
      onClick={(event) => {
        event.stopPropagation();
        handleAppLinkClick(href, event);
      }}
    >
      {children}
    </a>
  );
}

function NoticeRichText({
  text,
  href,
  className,
}: {
  text: string;
  href?: string;
  className?: string;
}) {
  const parts = noticeParts(text);
  const nodes = parts.map((part, index) =>
    part.href ? (
      <NoticeLink key={`${part.href}-${index}`} href={part.href}>
        {part.text}
      </NoticeLink>
    ) : (
      <span key={index}>{part.text}</span>
    ),
  );
  if (href && parts.length === 1 && !parts[0]?.href) {
    return (
      <NoticeLink href={href} className={className}>
        {text}
      </NoticeLink>
    );
  }
  return <span className={className}>{nodes}</span>;
}

function pickProbe(probes: StatusProbe[] | undefined, ids: string[]): StatusProbe | undefined {
  if (!probes?.length) return undefined;
  for (const id of ids) {
    const hit = probes.find((probe) => probe.id === id);
    if (hit) return hit;
  }
  return undefined;
}

function probeState(probe: StatusProbe | undefined): ProbeState {
  if (!probe) return "unknown";
  return probe.state === "ok" ? "ok" : "down";
}

function fmtUsdCompact(value: number): string {
  if (value < 0.01) return `$${value.toFixed(4)}`;
  if (value < 10) return `$${value.toFixed(3)}`;
  return `$${value.toFixed(2)}`;
}

function formatAgo(iso: string | undefined | null): string | null {
  if (!iso) return null;
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return null;
  const sec = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (sec < 45) return `${sec}s`;
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))}m`;
  if (sec < 86400) return `${Math.max(1, Math.round(sec / 3600))}h`;
  return new Date(then).toLocaleDateString();
}

function statusPageUrl(statusUrl: string): string {
  try {
    const url = new URL(statusUrl);
    url.pathname = url.pathname.replace(/\/status\.json$/i, "/") || "/";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return "https://status.polymech.info/";
  }
}

function readSeen(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function writeSeen(ids: Set<string>): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...ids]));
  } catch {
    /* ignore quota */
  }
}

function Led({ state }: { state: ProbeState }) {
  const color =
    state === "ok"
      ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.65)]"
      : state === "down"
        ? "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.7)]"
        : "bg-neutral-400 dark:bg-neutral-500";
  const ping =
    state === "ok"
      ? "bg-emerald-400"
      : state === "down"
        ? "bg-red-400"
        : "bg-neutral-400";
  return (
    <span className="relative inline-flex h-2 w-2 shrink-0" aria-hidden="true">
      {state !== "unknown" ? (
        <span className={`absolute inset-0 rounded-full ${ping} opacity-50 motion-safe:animate-ping`} />
      ) : null}
      <span className={`relative inline-flex h-2 w-2 rounded-full ${color}`} />
    </span>
  );
}

function noticeTone(kind: string | undefined): string {
  if (kind === "down") return "text-red-600 dark:text-red-400";
  if (kind === "warn") return "text-amber-700 dark:text-amber-300";
  return "text-sky-700 dark:text-sky-300";
}

export function HomeWidgetServerStatus({
  title = "Services",
  statusUrl = DEFAULT_STATUS_URL,
  updateIntervalMin = DEFAULT_UPDATE_INTERVAL_MIN,
  isEditMode,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<StatusPayload | null>(null);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<Set<string>>(() => (typeof window === "undefined" ? new Set() : readSeen()));
  const credit = usePixlwizCredit();
  const intervalMs = updateIntervalMs(updateIntervalMin);

  const load = useCallback(() => {
    const url = statusUrl.trim() || DEFAULT_STATUS_URL;
    setError(null);
    void fetch(url, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as StatusPayload;
      })
      .then((payload) => {
        setData(payload);
        setError(null);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => setLoading(false));
  }, [statusUrl]);

  useEffect(() => {
    setLoading(true);
    load();
    const timer = window.setInterval(() => {
      load();
      credit.refresh(true);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [load, intervalMs, credit.refresh]);

  const notices = useMemo(
    () => (Array.isArray(data?.notifications) ? data.notifications.filter((row) => row?.id) : []),
    [data],
  );
  const unread = notices.filter((row) => !seen.has(row.id)).length;

  useEffect(() => {
    if (!open || notices.length === 0) return;
    setSeen((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const row of notices) {
        if (!next.has(row.id)) {
          next.add(row.id);
          changed = true;
        }
      }
      if (changed) writeSeen(next);
      return changed ? next : prev;
    });
  }, [open, notices]);

  const toggleNotices = () => setOpen((prev) => !prev);

  const ago = formatAgo(data?.updated);
  const pageUrl = statusPageUrl(statusUrl.trim() || DEFAULT_STATUS_URL);
  const bubble = unread > 9 ? "9+" : String(unread);
  const creditOk = credit.data?.ok === true;
  const spend = creditOk ? (credit.data?.spend ?? 0) : null;
  const purchased = creditOk && typeof credit.data?.purchased_credits === "number"
    ? credit.data.purchased_credits
    : null;
  const remaining = creditOk && typeof credit.data?.remaining === "number"
    ? credit.data.remaining
    : null;
  const grant = purchased != null && credit.data?.remaining_source !== "budget_window";
  const spentLabel = spend == null ? "–" : fmtUsdCompact(spend);
  const creditsLabel = purchased != null ? fmtUsdCompact(purchased) : null;
  const remainingLabel = remaining != null ? fmtUsdCompact(remaining) : null;
  const nearLimit = grant && remaining != null && purchased != null
    ? purchased <= 0 || remaining <= 0 || remaining / purchased < 0.15
    : false;
  const spendTitle = grant && remainingLabel && creditsLabel
    ? `${t("remaining")} ${remainingLabel} / ${creditsLabel} ${t("credits")}`
    : spend == null
      ? t("spend")
      : `${t("spend")} ${spentLabel}`;
  const spendText = grant && remainingLabel && creditsLabel
    ? `${remainingLabel} / ${creditsLabel}`
    : spentLabel;
  const llmLogsUrl = joinServiceUrl(getServiceUrls().llmRouterBase, "/ui/logs/");

  const chip =
    "flex h-7 min-w-0 items-center gap-1 rounded-md border border-slate-300/55 bg-white/80 px-1.5 text-left transition-colors hover:border-sky-300/60 hover:bg-slate-100/80 dark:border-white/12 dark:bg-white/[0.04] dark:hover:border-sky-300/35 dark:hover:bg-white/[0.07]";

  return (
    <div className="flex flex-col gap-1 p-1">
      {title && (
        <p className="px-0.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
          {title}
        </p>
      )}

      <div className="flex items-center gap-1">
        {notices.length > 0 && (
          <button
            type="button"
            onClick={toggleNotices}
            aria-expanded={open}
            aria-label={open ? t("collapse") : t("expand")}
            title={t("notices")}
            className={`${chip} relative w-7 shrink-0 justify-center px-0`}
          >
            <Bell className="h-3.5 w-3.5 text-slate-700 dark:text-slate-200" />
            {unread > 0 && !open ? (
              <span className="absolute -right-1 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-red-500 px-0.5 text-[9px] font-semibold leading-none text-white">
                {bubble}
              </span>
            ) : null}
          </button>
        )}

        {loading && !data &&
          SERVICES.map((row) => (
            <div key={row.key} className="h-7 min-w-0 flex-1 rounded-md border border-slate-300/55 bg-white/80 dark:border-white/12 dark:bg-white/[0.04]" />
          ))}

        {data &&
          SERVICES.map((row) => {
            const probe = pickProbe(data.probes, row.probeIds);
            const state = probeState(probe);
            const Icon = row.Icon;
            const detail =
              state === "unknown"
                ? t("noProbe")
                : state === "down"
                  ? t("down")
                  : typeof probe?.ms === "number"
                    ? `${Math.round(probe.ms)} ms`
                    : "ok";
            return (
              <button
                key={row.key}
                type="button"
                disabled={isEditMode}
                onClick={() => openUrlDefault(pageUrl)}
                title={`${t(row.key)} · ${detail}${ago ? ` · ${t("updated")} ${ago}` : ""}`}
                aria-label={`${t(row.key)} ${detail}`}
                className={`${chip} flex-1 disabled:hover:border-slate-300/55 disabled:hover:bg-white/80 dark:disabled:hover:border-white/12 dark:disabled:hover:bg-white/[0.04]`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    state === "ok"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : state === "down"
                        ? "text-red-600 dark:text-red-400"
                        : "text-neutral-400"
                  }`}
                />
                <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-slate-900 dark:text-slate-100">
                  {t(row.key)}
                </span>
                <Led state={state} />
              </button>
            );
          })}

        {llmLogsUrl.startsWith("http") && !isEditMode ? (
          <button
            type="button"
            onClick={() => openUrlDefault(llmLogsUrl)}
            title={spendTitle}
            aria-label={spendTitle}
            className={`${chip} shrink-0 px-1.5 font-mono text-[10px] tabular-nums ${
              nearLimit
                ? "border-amber-400/70 bg-amber-100 text-amber-700 dark:border-amber-500/40 dark:bg-amber-900/40 dark:text-amber-300"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            {spendText}
          </button>
        ) : (
          <span
            title={spendTitle}
            aria-label={spendTitle}
            className={`${chip} shrink-0 px-1.5 font-mono text-[10px] tabular-nums ${
              nearLimit
                ? "border-amber-400/70 bg-amber-100 text-amber-700 dark:border-amber-500/40 dark:bg-amber-900/40 dark:text-amber-300"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            {spendText}
          </span>
        )}
      </div>

      {error && !data && (
        <p className="px-0.5 text-[11px] text-amber-700 dark:text-amber-300">{error}</p>
      )}

      {open && notices.length > 0 && (
        <ul className="rounded-md border border-slate-300/45 px-2 py-1 dark:border-white/10">
          {notices.map((row) => {
            const titleText = locText(row.title);
            const bodyText = locText(row.body);
            const stamp = formatAgo(row.at);
            const href = row.href ? safeNoticeHref(row.href) : undefined;
            return (
              <li key={row.id} className="border-b border-slate-200/70 py-1 last:border-b-0 dark:border-white/8">
                <p className={`text-xs font-medium ${noticeTone(row.kind)}`}>
                  <NoticeRichText text={titleText} href={href} />
                </p>
                {bodyText ? (
                  <p className="mt-0.5 text-[11px] leading-snug text-neutral-600 dark:text-neutral-400">
                    <NoticeRichText text={bodyText} />
                  </p>
                ) : null}
                {stamp ? <p className="mt-0.5 text-[10px] text-neutral-400">{stamp}</p> : null}
              </li>
            );
          })}
        </ul>
      )}

      {isEditMode && (
        <p className="px-0.5 text-[10px] text-neutral-400">
          Polls {statusUrl.trim() || DEFAULT_STATUS_URL} · every {Math.round(intervalMs / 60_000)}m
        </p>
      )}
    </div>
  );
}
