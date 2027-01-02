import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { PM_A2UI_ENABLED } from "./chatConstants";
import { buildAssistantTurnMarkdown, buildUserMarkdown, collectReportArtifacts, folderDisplayName, formatChatRelativeTime, reportOutputText } from "./chatTurnFormat";

const LazyGenerativeUIInline = lazy(() => import("./GenerativeUIInline"));
import { ReportAiDialog } from "./ReportAiDialog";
import { acceptContextPathOpen, contextPathOpenTitle } from "./contextPathOpen";
import { llmUsageFooterText, type TurnLlmUsageAggregate } from "./llmUsageFormat";
import { composerSpeakStop } from "./composerHostActions";
import { isChromeChatHost, isWebChatHost } from "./chatHost";
import { hasWebProviderHost, postHost } from "./hostBridge";
import { selectedTextPreview } from "@pm/shared/inspect/selectedTextPrompt";
import { t } from "./i18n.js";
import { highlightMarkdownCodeBlocks } from "./highlightChatMarkdown";
import { AssistantMarkdownBody } from "./AssistantMarkdownBody";
import { linkifyLocalPathsInDom } from "./markdownSetup";
import { useMediaSrc } from "./mediaSrc";
import type { ChatEntry, ChatEntryRole } from "./pmChatStore";
import { computeFilmstripShown, usePmChatStore } from "./pmChatStore";
import { IconStop } from "./svgIcons";
import { copyTextToClipboard } from "./textUtils";
import { ExternalLink } from "@pm/shared/components/ExternalLink";
import { ConsentCard } from "@pm/shared/components/security/ConsentCard";
import { handleSystemBrowserLinkClick } from "@pm/shared/web/externalUrl";
import type { ConsentReplyPayload } from "@pm/shared/security/types";
import type { SearchCollectedEntity } from "@pm/shared/search/searchCollect";
import { SearchCollectPill } from "@pm/shared/search/SearchCollectPill";
import { parseCollectPlainText } from "@pm/shared/search/searchCollectPlainText";

// ── Security consent inline card ─────────────────────────────────────────
//
// Rendered as a bubble inside the chat transcript when the security
// gateway reaches a DecisionKind::Ask verdict.  The ConsentCard renders
// the tool/action/risk/lifetime UI; on decision it posts the consent reply to
// the host (resolves the C++ WebViewConsentDelegate promise).
function ConsentRequestInline({ entry }: { entry: ChatEntry }) {
  const submitConsent = usePmChatStore((s) => s.submitConsent);

  useEffect(() => {
    console.log("[consent-bridge] ConsentRequestInline mount", {
      entryId: entry.id,
      reqId: entry.consentReqId,
      answered: entry.consentAnswered,
      hasPayload: Boolean(entry.consentPayload),
      tool: entry.consentPayload?.tool,
    });
  }, [entry.id, entry.consentAnswered, entry.consentPayload, entry.consentReqId]);

  if (!entry.consentPayload) {
    console.warn("[consent-bridge] ConsentRequestInline: missing consentPayload", {
      entryId: entry.id,
      reqId: entry.consentReqId,
    });
    return null;
  }

  const handleDecide = (reply: ConsentReplyPayload) => {
    console.log("[consent-bridge] ConsentRequestInline.handleDecide", {
      reqId: reply.reqId,
      decision: reply.decision,
      lifetime: reply.lifetime,
    });
    const decision = reply.decision as "allow" | "deny" | "settings";
    if (decision === "settings") {
      // Tell host to open settings on the security tab.
      postHost({ kind: "openSettingsForConsent" });
    }
    submitConsent(reply);
  };

  const handleReview = () => {
    console.log("[consent-bridge] ConsentRequestInline.handleReview", {
      reqId: entry.consentPayload?.reqId,
    });
    postHost({
      kind: "aiConsentReviewRequest",
      reqId: entry.consentPayload?.reqId,
      request: entry.consentPayload,
    });
  };

  return (
    <ConsentCard
      request={entry.consentPayload}
      answered={entry.consentAnswered}
      answeredDecision={entry.consentDecision}
      onDecide={handleDecide}
      onReview={handleReview}
    />
  );
}

// ── ask_user inline questionary ──────────────────────────────────────────
//
// Rendered as a regular `assistant`-style bubble (so the agent voice flow
// stays continuous), but with an interactive form body instead of markdown.
// On submit/cancel we call `submitAsk` in the store, which posts the JSON
// reply to the host's `askUserReply` IPC handler (resolves the C++ promise).
//
// Keyboard map mirrors the FTXUI flow so the muscle memory transfers between
// CLI and UI: Enter = submit (Shift+Enter = newline in multiline text mode),
// Esc = cancel.
function extractAskPathHint(placeholder: string): string {
  const raw = placeholder.trim().replace(/^(e\.g\.|eg\.|example:)\s*/i, "").trim();
  if (!raw) return "";
  if (/^[A-Za-z]:[\\/]/.test(raw) || raw.startsWith("\\\\") || raw.startsWith("/") || raw.startsWith("~"))
    return raw;
  return "";
}

function resolveAskTextFallback(entry: ChatEntry, folder: string): string {
  const fromDefault = (entry.askDefaultText ?? "").trim();
  if (fromDefault) return fromDefault;
  const fromPlaceholder = extractAskPathHint(entry.askPlaceholder ?? "");
  if (fromPlaceholder) return fromPlaceholder;
  const folderTrim = folder.trim();
  if (!folderTrim) return "";
  const hint = `${entry.askQuestion ?? ""} ${entry.askPlaceholder ?? ""}`.toLowerCase();
  if (/\b(folder|directory|dir|path|file)\b/.test(hint)) return folderTrim;
  return "";
}

function AskUserInline({ entry }: { entry: ChatEntry }) {
  const submitAsk = usePmChatStore((s) => s.submitAsk);
  const dismissAsk = usePmChatStore((s) => s.dismissAsk);
  const folder = usePmChatStore((s) => s.folder);

  const kind = entry.askKind ?? "text";
  const question = entry.askQuestion ?? entry.text ?? "";
  const options = entry.askOptions ?? [];
  const placeholder = entry.askPlaceholder ?? "";
  const multiline = entry.askMultiline === true;
  const reqId = entry.askReqId ?? "";
  const answered = entry.askAnswered === true;
  const textFallback = resolveAskTextFallback(entry, folder);

  // Prefill so Enter confirms the suggested path / current folder instead of
  // submitting an empty string while the placeholder still looks like the value.
  const [text, setText] = useState<string>(() => (entry.askDefaultText ?? "").trim() || textFallback);
  const [choiceIndex, setChoiceIndex] = useState<number>(
    typeof entry.askDefaultIndex === "number" ? entry.askDefaultIndex : 0,
  );
  const [multiChecked, setMultiChecked] = useState<boolean[]>(() => {
    const arr = new Array(options.length).fill(false) as boolean[];
    for (const idx of entry.askDefaultIndices ?? []) {
      if (idx >= 0 && idx < arr.length) arr[idx] = true;
    }
    return arr;
  });
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (answered) return;
    // Autofocus the first interactive control so the user can start typing /
    // arrow-keying immediately without hunting for the form.
    inputRef.current?.focus();
  }, [answered]);

  const onSubmitText = () => {
    if (answered || !reqId) return;
    const typed = text.trim();
    const value = typed || textFallback;
    if (!typed && value) {
      submitAsk(reqId, {
        stoppedBy: (entry.askDefaultText ?? "").trim() ? "default" : "submitted",
        kind: "text",
        text: value,
      });
      return;
    }
    submitAsk(reqId, { stoppedBy: "submitted", kind: "text", text: value });
  };

  const onSubmitChoice = (idx?: number) => {
    if (answered || !reqId) return;
    const final = idx ?? choiceIndex;
    if (final < 0 || final >= options.length) return;
    submitAsk(reqId, { stoppedBy: "submitted", kind: "choice", index: final });
  };

  const onSubmitMulti = () => {
    if (answered || !reqId) return;
    const indices: number[] = [];
    multiChecked.forEach((on, i) => { if (on) indices.push(i); });
    submitAsk(reqId, { stoppedBy: "submitted", kind: "multi_choice", indices });
  };

  const onSubmitConfirm = (value: boolean) => {
    if (answered || !reqId) return;
    submitAsk(reqId, { stoppedBy: "submitted", kind: "confirm", bool: value });
  };

  const onCancel = () => {
    if (answered || !reqId) return;
    submitAsk(reqId, { stoppedBy: "cancelled" });
    dismissAsk(reqId, "cancelled");
  };

  const headerLabel =
    kind === "confirm" ? "Confirm"
    : kind === "choice" ? "Pick one"
    : kind === "multi_choice" ? "Pick any"
    : "Answer";

  // Recorded-answer view: collapse to a compact summary chip so the bubble
  // doesn't keep an interactive form around after the agent already moved on.
  if (answered) {
    let answerLabel = "";
    if (entry.askStoppedBy === "cancelled") answerLabel = "cancelled";
    else if (entry.askStoppedBy === "timeout") answerLabel = "timed out";
    else if (entry.askStoppedBy === "error") answerLabel = "error";
    else if (kind === "text") {
      const shown = (entry.askAnswerText ?? "").trim() || textFallback;
      answerLabel = shown ? shown : "(empty)";
    }
    else if (kind === "choice")
      answerLabel = typeof entry.askAnswerIndex === "number" && options[entry.askAnswerIndex]
        ? options[entry.askAnswerIndex] : "?";
    else if (kind === "multi_choice")
      answerLabel = (entry.askAnswerIndices ?? [])
        .map((i) => options[i]).filter(Boolean).join(", ") || "(none)";
    else if (kind === "confirm")
      answerLabel = entry.askAnswerBool ? "Yes" : "No";

    const badgeTone =
      entry.askStoppedBy === "cancelled" || entry.askStoppedBy === "timeout" || entry.askStoppedBy === "error"
        ? "border-amber-400/50 bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
        : "border-emerald-400/50 bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300";
    return (
      <div className="min-w-0">
        <div className="mb-1 text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {headerLabel}
        </div>
        <div className="pm-body whitespace-pre-wrap text-sm">{question}</div>
        <div className={`mt-2 inline-flex max-w-full items-center gap-1.5 rounded border px-2 py-0.5 text-xs ${badgeTone}`}>
          <span>→</span>
          <span className="truncate">{answerLabel}</span>
        </div>
      </div>
    );
  }

  const submitBtn = (label: string, onClick: () => void, primary = true) => (
    <button
      type="button"
      className={
        "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors " +
        (primary
          ? "border-sky-500/60 bg-sky-500/15 text-sky-700 hover:bg-sky-500/25 dark:text-sky-300"
          : "border-slate-400/50 bg-slate-500/10 text-slate-700 hover:bg-slate-500/20 dark:text-slate-300")
      }
      onClick={onClick}
    >
      {label}
    </button>
  );

  let formBody: ReactNode;
  if (kind === "text") {
    formBody = (
      <div className="mt-2 flex flex-col gap-2">
        {multiline ? (
          <textarea
            ref={(el) => { inputRef.current = el; }}
            className="min-h-[3rem] w-full rounded-md border border-slate-300 bg-white/95 px-2 py-1.5 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
            placeholder={placeholder}
            value={text}
            onChange={(ev) => setText(ev.target.value)}
            onKeyDown={(ev) => {
              if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
                ev.preventDefault();
                onSubmitText();
              } else if (ev.key === "Escape") {
                ev.preventDefault();
                onCancel();
              }
            }}
          />
        ) : (
          <input
            ref={(el) => { inputRef.current = el; }}
            type="text"
            className="w-full rounded-md border border-slate-300 bg-white/95 px-2 py-1.5 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
            placeholder={placeholder}
            value={text}
            onChange={(ev) => setText(ev.target.value)}
            onKeyDown={(ev) => {
              if (ev.key === "Enter") {
                ev.preventDefault();
                onSubmitText();
              } else if (ev.key === "Escape") {
                ev.preventDefault();
                onCancel();
              }
            }}
          />
        )}
        <div className="flex items-center justify-end gap-2">
          {submitBtn("Cancel", onCancel, false)}
          {submitBtn(multiline ? "Submit (Ctrl+Enter)" : "Submit (Enter)", onSubmitText)}
        </div>
      </div>
    );
  } else if (kind === "choice") {
    formBody = (
      <ul className="mt-2 flex flex-col gap-1.5 p-0">
        {options.map((opt, i) => (
          <li key={`${reqId}-${i}`} className="list-none">
            <button
              type="button"
              className={
                "flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-sm transition-colors " +
                (i === choiceIndex
                  ? "border-sky-500/60 bg-sky-500/15 text-sky-700 dark:text-sky-200"
                  : "border-slate-300/70 bg-white/60 text-slate-700 hover:bg-slate-200/40 dark:border-slate-600 dark:bg-slate-800/40 dark:text-slate-200 dark:hover:bg-slate-700/40")
              }
              onClick={() => { setChoiceIndex(i); onSubmitChoice(i); }}
            >
              <span className={
                "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border " +
                (i === choiceIndex
                  ? "border-sky-500 bg-sky-500"
                  : "border-slate-400 dark:border-slate-500")
              }>
                {i === choiceIndex ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                ) : null}
              </span>
              <span className="min-w-0 flex-1 truncate">{opt}</span>
            </button>
          </li>
        ))}
        <li className="mt-1 flex items-center justify-end gap-2 list-none">
          {submitBtn("Cancel", onCancel, false)}
        </li>
      </ul>
    );
  } else if (kind === "multi_choice") {
    formBody = (
      <div className="mt-2 flex flex-col gap-1.5">
        {options.map((opt, i) => (
          <label
            key={`${reqId}-${i}`}
            className="flex items-center gap-2 rounded-md border border-slate-300/70 bg-white/60 px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-200/40 dark:border-slate-600 dark:bg-slate-800/40 dark:text-slate-200 dark:hover:bg-slate-700/40"
          >
            <input
              type="checkbox"
              className="h-3.5 w-3.5"
              checked={multiChecked[i] === true}
              onChange={(ev) => {
                const next = multiChecked.slice();
                next[i] = ev.target.checked;
                setMultiChecked(next);
              }}
            />
            <span className="min-w-0 flex-1 truncate">{opt}</span>
          </label>
        ))}
        <div className="mt-1 flex items-center justify-end gap-2">
          {submitBtn("Cancel", onCancel, false)}
          {submitBtn("Submit", onSubmitMulti)}
        </div>
      </div>
    );
  } else {
    // confirm
    const defaultBool = entry.askDefaultBool;
    formBody = (
      <div className="mt-2 flex items-center justify-end gap-2">
        {submitBtn("Cancel", onCancel, false)}
        <button
          type="button"
          ref={(el) => { if (defaultBool === false) inputRef.current = el as unknown as HTMLInputElement; }}
          className="rounded-md border border-rose-400/60 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
          onClick={() => onSubmitConfirm(false)}
        >
          No
        </button>
        <button
          type="button"
          ref={(el) => { if (defaultBool !== false) inputRef.current = el as unknown as HTMLInputElement; }}
          className="rounded-md border border-emerald-500/60 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300"
          onClick={() => onSubmitConfirm(true)}
        >
          Yes
        </button>
      </div>
    );
  }

  return (
    <div className="min-w-0">
      <div className="mb-1 text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {headerLabel}
      </div>
      <div className="pm-body whitespace-pre-wrap text-sm">{question}</div>
      {formBody}
    </div>
  );
}

function contextFileLabel(path: string): string {
  const parts = path.split(/[/\\]/).filter(Boolean);
  return parts[parts.length - 1] || path;
}

function collectedEntityFromPath(path: string): SearchCollectedEntity {
  const label = contextFileLabel(path);
  const folder = /[\\/]$/.test(path);
  return {
    id: path,
    kind: folder ? "folder" : "file",
    label,
    description: path,
    hit: { path, title: label, kind: folder ? "folder" : "file" },
  };
}

/** Renders user message text, converting @[kind:label](description) tokens into read-only pills. */
function UserTextWithPills({ text }: { text: string }) {
  const openContextPath = usePmChatStore((s) => s.openContextPath);
  const segments = parseCollectPlainText(text);
  const hasPills = segments.some((s) => s.type === "pill");
  if (!hasPills) return <>{text}</>;

  const onPillActivate = (entity: SearchCollectedEntity, e: MouseEvent | KeyboardEvent) => {
    const path = String(entity.hit?.path || "").trim()
      || (entity.kind === "skill" ? String(entity.description || "").trim() : "");
    if (!path) return;
    if (entity.kind === "skill" && !/[\\/]/.test(path) && !/\.md$/i.test(path)) return;
    e.preventDefault();
    const detail = "detail" in e ? e.detail : undefined;
    if (!acceptContextPathOpen(path, detail)) return;
    openContextPath(path, e, { gallery: "transcript" });
  };

  return (
    <>
      {segments.map((seg) =>
        seg.type === "text" ? (
          <span key={seg.id}>{seg.value}</span>
        ) : (
          <span
            key={seg.id}
            role={seg.entity.hit?.path || seg.entity.kind === "skill" ? "button" : undefined}
            tabIndex={seg.entity.hit?.path || seg.entity.kind === "skill" ? 0 : undefined}
            className={
              seg.entity.hit?.path || seg.entity.kind === "skill"
                ? "inline-flex cursor-pointer"
                : undefined
            }
            onClick={(e) => onPillActivate(seg.entity, e)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") onPillActivate(seg.entity, e);
            }}
          >
            <SearchCollectPill entity={seg.entity} inline />
          </span>
        ),
      )}
    </>
  );
}

function promptContextSig(folder: string, paths: readonly string[]): string {
  const norm = (p: string) =>
    p.trim().replace(/\\/g, "/").replace(/\/+$/u, "").toLowerCase();
  const files = paths.map(norm).filter(Boolean).sort();
  return `${norm(folder)}\0${files.join("\0")}`;
}

function precedingUserContextSig(entries: ChatEntry[], userSourceIndex: number): string {
  for (let i = userSourceIndex - 1; i >= 0; i -= 1) {
    if (entries[i].role !== "user") continue;
    const prev = entries[i];
    return promptContextSig(
      prev.folderHint || "",
      prev.contextPaths?.filter((x) => x.trim()) ?? [],
    );
  }
  return "";
}

function UserMessageContextPills({
  paths,
  variant,
}: {
  paths: string[];
  variant: "context" | "result";
}) {
  const openContextPath = usePmChatStore((s) => s.openContextPath);
  if (!paths.length) return null;
  const gallery = variant === "result" ? "transcript" : "selection";
  const label = variant === "result" ? t("userMessageResultsAria") : t("userMessageRefsAria");

  return (
    <ul className="pm-prompt-pills m-0 flex min-w-0 list-none flex-wrap items-center gap-1 p-0" aria-label={label}>
      {paths.map((p) => {
        const entity = collectedEntityFromPath(p);
        return (
          <li key={p} className="m-0 p-0">
            <span
              role="button"
              tabIndex={0}
              title={p}
              className="search-collect-pill-wrap search-collect-pill-wrap--clickable inline-flex cursor-pointer"
              onClick={(e) => {
                e.preventDefault();
                if (!acceptContextPathOpen(p, e.detail)) return;
                openContextPath(p, e, { gallery });
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openContextPath(p, e, { gallery });
                }
              }}
            >
              <SearchCollectPill entity={entity} inline />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function lastUserEntryId(entries: ChatEntry[]): number {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    if (entries[i].role === "user") return entries[i].id;
  }
  return -1;
}

/** User bubble: prefer usage stored on the user row; else legacy data on the assistant below until the next user. */
function llmUsageForUserDisplay(entries: ChatEntry[], userSourceIndex: number): TurnLlmUsageAggregate | undefined {
  const u = entries[userSourceIndex];
  if (!u || u.role !== "user") return undefined;
  if (u.llmUsage) return u.llmUsage;
  for (let i = userSourceIndex + 1; i < entries.length; i += 1) {
    if (entries[i].role === "user") break;
    if (entries[i].role === "assistant" && entries[i].llmUsage) return entries[i].llmUsage;
  }
  return undefined;
}

/** Assistant footer: prefer row usage; else usage saved only on the originating user (older sessions). */
function llmUsageForAssistantDisplay(
  entries: ChatEntry[],
  assistantSourceIndex: number,
  row: ChatEntry,
): TurnLlmUsageAggregate | undefined {
  if (row.llmUsage) return row.llmUsage;
  for (let j = assistantSourceIndex - 1; j >= 0; j -= 1) {
    if (entries[j].role === "user") return entries[j].llmUsage;
  }
  return undefined;
}

/** Tool `durationMs` in the same turn — session-reports adds this to LLM ms for wall time. */
function toolDurationMsInTurn(entries: ChatEntry[], sourceIndex: number): number {
  let i = sourceIndex;
  if (entries[i]?.role === "assistant") {
    while (i > 0 && entries[i].role !== "user") i -= 1;
    if (entries[i]?.role === "user") i += 1;
    else i = sourceIndex;
  } else if (entries[i]?.role === "user") {
    i += 1;
  }
  let ms = 0;
  for (; i < entries.length; i += 1) {
    if (entries[i].role === "user") break;
    const d = entries[i].durationMs;
    if (typeof d === "number" && Number.isFinite(d) && d > 0) ms += d;
  }
  return ms;
}

function usageFooterLine(
  usage: TurnLlmUsageAggregate | undefined,
  entries: ChatEntry[],
  sourceIndex: number,
): string {
  if (!usage) return "";
  return llmUsageFooterText(usage, { toolMs: toolDurationMsInTurn(entries, sourceIndex) });
}

function bubbleClass(role: ChatEntryRole): string {
  switch (role) {
    case "user":
      return "pm-bubble--user";
    case "assistant":
      return "pm-bubble--assistant";
    case "image":
      return "pm-bubble--image";
    case "tool":
    case "file":
      return "pm-bubble--tool";
    case "error":
      return "pm-bubble--error";
    case "system":
      return "pm-bubble--system";
    case "ask":
      return "pm-bubble--assistant";
    case "shell":
      return "pm-bubble--shell";
    case "thinking":
      return "pm-bubble--thinking";
    default:
      return "pm-bubble--system";
  }
}

function copyTone(role: ChatEntryRole): "user" | "neutral" | "tool" | "error" {
  if (role === "user") return "user";
  if (role === "tool" || role === "file" || role === "shell" || role === "thinking") return "neutral";
  if (role === "error") return "error";
  return "neutral";
}

function BubbleCopyButton({
  text,
  markdown,
  tone,
}: {
  text: string;
  /** When set, clipboard receives Markdown (full turn / user details). */
  markdown?: string;
  tone: "user" | "neutral" | "tool" | "error";
}) {
  const [copied, setCopied] = useState(false);
  const payload = markdown?.trim() ? markdown : text;
  const onCopy = useCallback(() => {
    if (!payload) return;
    void copyTextToClipboard(payload).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      },
      () => {},
    );
  }, [payload]);

  if (!payload) return null;

  const toneCls =
    tone === "user"
      ? "pm-bubble-copy--user"
      : tone === "tool"
        ? "pm-bubble-copy--tool"
        : tone === "error"
          ? "pm-bubble-copy--error"
          : "pm-bubble-copy--neutral";

  const tip = markdown?.trim() ? t("bubbleCopyMarkdownTip") : t("bubbleCopyTip");

  return (
    <button
      type="button"
      className={`pm-bubble-copy ${toneCls}${copied ? " pm-bubble-copy--ok" : ""}`}
      title={copied ? t("bubbleCopied") : tip}
      aria-label={copied ? t("bubbleCopied") : tip}
      onClick={onCopy}
    >
      {copied ? (
        <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M20 6L9 17l-5-5" />
        </svg>
      ) : (
        <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
          <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
        </svg>
      )}
    </button>
  );
}

function BubbleStopButton({ onStop }: { onStop: () => void }) {
  return (
    <button
      type="button"
      className="pm-bubble-stop"
      title={t("btnStop")}
      aria-label={t("btnStop")}
      onClick={(ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onStop();
      }}
    >
      <IconStop />
    </button>
  );
}

type ImgRowProps = { pathRaw: string; /** Larger preview inside user bubble (vs standalone transcript image row). */ embedded?: boolean };
function GeneratedImageRow({ pathRaw, embedded }: ImgRowProps) {
  const openContextPath = usePmChatStore((s) => s.openContextPath);
  const url = useMediaSrc(pathRaw);
  const fname = pathRaw.split(/[\\/]/).pop() || "";
  const [failed, setFailed] = useState(false);

  const title = contextPathOpenTitle(pathRaw);

  const onActivate = (e: MouseEvent | KeyboardEvent) => {
    e.preventDefault();
    openContextPath(pathRaw, e, { gallery: "transcript" });
  };

  const wrapCls = embedded ? "min-w-0 max-w-full" : "pm-body pm-md";
  const imgCls = embedded
    ? "max-h-[min(70vh,26rem)] w-full min-h-[10rem] rounded-lg border border-white/25 object-contain shadow-sm group-hover:ring-2 group-hover:ring-white/40 dark:border-slate-500/50 dark:group-hover:ring-slate-400/50"
    : "max-w-full rounded-lg border border-slate-200/80 object-contain dark:border-slate-600/80 group-hover:ring-2 group-hover:ring-slate-400/50";
  const fnameCls = embedded
    ? "mt-1.5 truncate text-xs text-white/80 dark:text-slate-300"
    : "mt-1 truncate text-xs text-slate-500 dark:text-slate-400";

  return (
    <div className={wrapCls}>
      <div
        className={`pm-open-generated-img group ${embedded ? "block w-full" : "inline-block max-w-full"} cursor-pointer select-none`}
        role="button"
        tabIndex={0}
        title={title}
        onClick={(e) => {
          e.preventDefault();
          onActivate(e);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onActivate(e);
          }
        }}
      >
        {!failed && url ? (
          <img className={imgCls} src={url} alt={fname} draggable={false} onError={() => setFailed(true)} style={{ imageRendering: 'auto' }} />
        ) : failed ? (
          <div className="mt-1 text-xs text-red-600 dark:text-red-400">
            {t("imgLoadErrorPrefix")}
            {url || pathRaw}
          </div>
        ) : null}
        <div className={fnameCls} title={pathRaw}>
          {fname}
        </div>
      </div>
    </div>
  );
}

function bodyClassFor(role: ChatEntryRole): string {
  if (role === "tool" || role === "file" || role === "shell") return "pm-body-tool";
  if (role === "error") return "pm-body-error";
  if (role === "system") return "pm-body-system";
  return "";
}

/** Suffix written by ChatWebPanel when a path tool returns `replicate_web_url` (e.g. create_video). */
const REPLICATE_URL_SUFFIX = "\u2014 Replicate: ";

function textWithHttpLinks(text: string): ReactNode {
  const re = /https?:\/\/[^\s<>]+/g;
  const nodes: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = re.exec(text))) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const url = match[0].replace(/[),.;]+$/u, "");
    nodes.push(
      <ExternalLink
        key={key}
        href={url}
        className="break-all underline decoration-slate-400/80 underline-offset-2 hover:text-sky-600 dark:hover:text-sky-400"
      >
        {url}
      </ExternalLink>,
    );
    key += 1;
    last = match.index + url.length;
  }
  if (!nodes.length) return text;
  if (last < text.length) nodes.push(text.slice(last));
  return <>{nodes}</>;
}

function toolTextWithOptionalReplicateLink(text: string): ReactNode {
  const i = text.indexOf(REPLICATE_URL_SUFFIX);
  if (i < 0) return text;
  const url = text.slice(i + REPLICATE_URL_SUFFIX.length).trim();
  if (!/^https:\/\/.+/u.test(url)) return text;
  return (
    <>
      {text.slice(0, i + REPLICATE_URL_SUFFIX.length)}
      <ExternalLink
        href={url}
        className="break-all underline decoration-slate-400/80 underline-offset-2 hover:text-sky-600 dark:hover:text-sky-400"
      >
        {url}
      </ExternalLink>
    </>
  );
}

const SHELL_CODE_CLASS_RE = /(?:^|\s)language-(?:bash|bat|cmd|console|powershell|ps1|pwsh|sh|shell|terminal|zsh)(?:\s|$)/i;

function isShellCodeBlock(code: HTMLElement): boolean {
  if (SHELL_CODE_CLASS_RE.test(code.className)) return true;
  const pre = code.closest("pre");
  const preClass = pre instanceof HTMLElement ? pre.className : "";
  return SHELL_CODE_CLASS_RE.test(preClass);
}

function postCodeToConsoleDraft(text: string): void {
  const code = text.replace(/\n$/, "");
  if (!code.trim()) return;
  postHost({
    t: "cweb_bus",
    payload: {
      t: "cweb_host",
      cmd: "pasteInConsole",
      text: code,
    },
  });
}

const CODE_COPY_ICON =
  '<svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
  '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"></rect>' +
  '<path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"></path>' +
  "</svg>";
const CODE_COPIED_ICON =
  '<svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
  '<path d="M20 6L9 17l-5-5"></path>' +
  "</svg>";

function addCodeBlockActions(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>(".pm-md pre > code").forEach((code) => {
    const pre = code.closest("pre");
    if (!(pre instanceof HTMLElement)) return;
    const shell = isShellCodeBlock(code);
    pre.classList.add("pm-code-copy-wrap");

    if (shell && !pre.querySelector(":scope > .pm-code-send-console")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pm-code-send-console";
      btn.title = "Stage in console";
      btn.setAttribute("aria-label", "Stage command in console");
      btn.dataset.codeAction = "console";
      btn.innerHTML =
        '<svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
        '<path d="m7 8 4 4-4 4"></path>' +
        '<path d="M13 17h4"></path>' +
        '<path d="M4 5h16v14H4z"></path>' +
        "</svg>";
      pre.appendChild(btn);
    }

    if (!pre.querySelector(":scope > .pm-code-copy")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pm-code-copy";
      const tip = shell ? "Copy command" : "Copy code";
      btn.title = tip;
      btn.setAttribute("aria-label", tip);
      btn.dataset.copyCode = shell ? "shell" : "code";
      btn.innerHTML = CODE_COPY_ICON;
      pre.appendChild(btn);
    }
  });
}

type DisplayRow = { entry: ChatEntry; sourceIndex: number; folderHint?: string };

/**
 * Restore realtime turn order for display. STT finalises the user utterance
 * after the assistant reply is already streaming, so realtime user/assistant
 * entries carry a `seqId` (see pmChatStore). Reorder ONLY the seqId-carrying
 * entries among the slots they occupy; every other entry keeps its exact
 * insertion position, so regular (non-realtime) chat is untouched.
 */
function orderBySeqId(entries: ChatEntry[]): ChatEntry[] {
  const slots: number[] = [];
  const seqEntries: ChatEntry[] = [];
  for (let k = 0; k < entries.length; k++) {
    if (entries[k].seqId != null) {
      slots.push(k);
      seqEntries.push(entries[k]);
    }
  }
  if (seqEntries.length < 2) return entries; // nothing to reorder
  seqEntries.sort((a, b) => (a.seqId! - b.seqId!));
  const out = entries.slice();
  for (let k = 0; k < slots.length; k++) out[slots[k]] = seqEntries[k];
  return out;
}

function buildDisplayRows(entries: ChatEntry[]): DisplayRow[] {
  // Tool/file/shell/consent/ask/assistant rows stay in insertion order so a
  // consent card sits next to the tool call that triggered it (local llama
  // used to look like a "gap" because tools were buried in the user bubble
  // and hidden unless the toolbar toggle was on). System entries that only
  // carry a folderHint (setRunFolder) stay hidden. A system line with text
  // and no folderHint is shown, which is how a report URL lands in the
  // transcript. folderHint still propagates so bare filenames resolve.
  const out: DisplayRow[] = [];
  let activeFolderHint: string | undefined;
  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i];
    const r = e.role;
    if (r === "user") {
      activeFolderHint = e.folderHint?.trim() || activeFolderHint;
      out.push({ entry: e, sourceIndex: i, folderHint: activeFolderHint });
    } else if (r === "system") {
      if (e.folderHint?.trim()) activeFolderHint = e.folderHint!.trim();
      else if ((e.text || "").trim())
        out.push({ entry: e, sourceIndex: i, folderHint: activeFolderHint });
    } else {
      out.push({ entry: e, sourceIndex: i, folderHint: activeFolderHint });
    }
  }
  return out;
}

function formatToolDuration(ms?: number): string | null {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return null;
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

function collapseRepeatedLines(text: string): string {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  for (const line of lines) {
    if (out.length > 0 && out[out.length - 1] === line) continue;
    out.push(line);
  }
  return out.join("\n");
}

function toolEntryDedupeKey(entry: ChatEntry): string {
  return `${entry.role}\0${collapseRepeatedLines(entry.text || "").trim()}`;
}

function dedupeToolRowsInTurn(rows: DisplayRow[]): DisplayRow[] {
  const seen = new Set<string>();
  const out: DisplayRow[] = [];
  for (const row of rows) {
    if (row.entry.role === "user") seen.clear();
    if (row.entry.role === "tool" || row.entry.role === "file") {
      const key = toolEntryDedupeKey(row.entry);
      if (seen.has(key)) continue;
      seen.add(key);
    }
    out.push(row);
  }
  return out;
}

type DisplayBlock =
  | { kind: "row"; row: DisplayRow }
  | { kind: "tools"; rows: DisplayRow[] };

function groupToolRows(rows: DisplayRow[]): DisplayBlock[] {
  const out: DisplayBlock[] = [];
  let i = 0;
  while (i < rows.length) {
    const role = rows[i].entry.role;
    if (role === "tool" || role === "file") {
      const start = i;
      while (i < rows.length) {
        const r = rows[i].entry.role;
        if (r !== "tool" && r !== "file") break;
        i += 1;
      }
      const chunk = rows.slice(start, i);
      if (isChromeChatHost() || isWebChatHost() || chunk.length >= 2) {
        out.push({ kind: "tools", rows: chunk });
      } else {
        out.push({ kind: "row", row: chunk[0] });
      }
    } else {
      out.push({ kind: "row", row: rows[i] });
      i += 1;
    }
  }
  return out;
}

function ToolRowActions({ entry }: { entry: ChatEntry }) {
  const deleteEntry = usePmChatStore((s) => s.deleteEntry);
  const copyText = entry.text || "";
  return (
    <span className="ml-auto flex shrink-0 items-center gap-0.5 opacity-0 group-hover/tool:opacity-100 focus-within:opacity-100">
      {copyText ? <BubbleCopyButton text={copyText} tone="neutral" /> : null}
      <button
        type="button"
        className="inline-flex shrink-0 rounded p-0.5 text-slate-400 hover:bg-red-100/80 hover:text-red-600 dark:text-slate-500 dark:hover:bg-red-900/40 dark:hover:text-red-400"
        title="Delete message"
        onClick={(ev) => {
          ev.stopPropagation();
          deleteEntry(entry.id);
        }}
      >
        <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M18 6L6 18M6 6l12 12" />
        </svg>
      </button>
    </span>
  );
}

function ToolCallBubble({
  entry,
  inTimeline,
}: {
  entry: ChatEntry;
  inTimeline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const postStop = usePmChatStore((s) => s.postStop);
  const running = !!entry.toolRunning;
  const text = collapseRepeatedLines(entry.text || "");
  const preview = toolTimelineLabel(text);
  const previewShort = preview.length > 140 ? `${preview.slice(0, 137)}…` : preview;
  const canExpand = Boolean(text.trim()) && (text.includes("\n") || text.trim().length > preview.length + 12 || preview.length > 140);
  const dur = formatToolDuration(entry.durationMs ?? toolLineMs(text));
  const meta = [entry.toolProvider, entry.toolModel].filter(Boolean).join(" ");
  const hasReplicate = entry.role === "tool" && text.includes(REPLICATE_URL_SUFFIX);

  const toggleOpen = () => {
    if (canExpand) setOpen((v) => !v);
  };

  return (
    <div className="group/tool min-w-0">
      <div
        role={canExpand ? "button" : undefined}
        tabIndex={canExpand ? 0 : undefined}
        onClick={toggleOpen}
        onKeyDown={(ev) => {
          if (!canExpand) return;
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            toggleOpen();
          }
        }}
        className={`pm-tool-tl-row${inTimeline ? "" : " pm-tool-tl-row--solo"}${canExpand ? " cursor-pointer" : ""}`}
      >
        <span className={`pm-tool-tl-dot${running ? " pm-tool-tl-dot--run" : ""}`} aria-hidden />
        {canExpand ? (
          <span className={`text-[9px] leading-none text-slate-400 transition-transform dark:text-slate-500 ${open ? "rotate-90" : ""}`}>
            ▶
          </span>
        ) : null}
        <span className="min-w-0 flex-1 truncate text-[11px] leading-tight text-slate-700 dark:text-slate-300">
          {previewShort || "(tool)"}
        </span>
        {meta ? (
          <span className="shrink-0 text-[10px] text-slate-500">{meta}</span>
        ) : null}
        {dur ? (
          <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-500">{dur}</span>
        ) : null}
        {running ? <BubbleStopButton onStop={/^\s*speak\b/.test(text) ? composerSpeakStop : postStop} /> : null}
        <ToolRowActions entry={entry} />
      </div>
      {open && canExpand ? (
        <pre className="pm-tool-detail pm-scroll">
          {hasReplicate ? toolTextWithOptionalReplicateLink(text) : text}
        </pre>
      ) : null}
    </div>
  );
}

const TOOL_TIMELINE_LABELS: Record<string, string> = {
  browser_read: "Read page",
  browser_find: "Find",
  browser_click: "Click",
  browser_type: "Type",
  browser_select: "Select",
  browser_navigate: "Open page",
  browser_scope: "Scope page",
  browser_batch: "Page actions",
  run: "Run",
  download_url: "Download",
  info_lookup: "Look up",
  write_file: "Write file",
  file_read: "Read file",
  file_glob: "Find files",
  file_search: "Search files",
  file_str_replace: "Edit file",
  file_delete: "Delete file",
  app_batch: "App actions",
  app_inspect_dump: "Inspect app",
  app_command: "App command",
  memory_find: "Search memory",
  service_page_get: "Open service page",
};

function crypticToken(token: string): boolean {
  const bare = token.replace(/^["'`]+|["'`]+$/g, "");
  if (/^(?:call|toolu|fc)_[A-Za-z0-9_-]{4,}$/.test(bare)) return true;
  if (bare.length < 6 || bare.length > 24) return false;
  if (!/^[A-Za-z0-9]+$/.test(bare)) return false;
  const digits = (bare.match(/\d/g) || []).length;
  const letters = (bare.match(/[A-Za-z]/g) || []).length;
  if (digits === 0 || letters === 0) return false;
  if (/^\d+[a-z]{1,4}$/i.test(bare) || /^[a-z]{2,6}\d{1,3}$/i.test(bare)) return false;
  return digits >= 2 || (/[a-z]/.test(bare) && /[A-Z]/.test(bare));
}

function toolTimelineLabel(text: string): string {
  const firstLine = (text || "").split(/\r?\n/).find((line) => line.trim()) ?? "";
  let raw = firstLine.trim().replace(/^⚡\s*/, "");
  raw = raw.replace(/\s+\d+ms\b/g, "");
  raw = raw.replace(/\b(ok|failed|done)\b/gi, "");
  raw = raw.replace(/[…]/g, " ").replace(/\.{3,}/g, " ");
  raw = raw.replace(/\s+/g, " ").trim();
  const tool = raw.match(/^([a-z][a-z0-9_]*)\b/);
  if (!tool) {
    const kept = raw.split(/\s+/).filter((part) => part && !crypticToken(part));
    const phrase = kept.join(" ").trim();
    return phrase.length > 88 ? `${phrase.slice(0, 85)}…` : phrase || "Tool";
  }
  const name = tool[1];
  const rest = raw
    .slice(tool[0].length)
    .trim()
    .split(/\s+/)
    .filter((part) => part && !crypticToken(part))
    .join(" ")
    .replace(/^["']|["']$/g, "")
    .trim();
  const friendly = TOOL_TIMELINE_LABELS[name] || name.replace(/_/g, " ");
  const phrase = rest ? `${friendly} ${rest}` : friendly;
  return phrase.length > 88 ? `${phrase.slice(0, 85)}…` : phrase;
}

function toolLineCallKey(text: string): string {
  const raw = (text || "").trim();
  const named = raw.match(/^([a-z][a-z0-9_]*)\s+([A-Za-z0-9]{6,16})\b/);
  return named ? `${named[1]}:${named[2]}` : "";
}

function toolLineMs(text: string): number | undefined {
  const match = (text || "").match(/(\d+)ms\b/);
  return match ? Number(match[1]) : undefined;
}

type TimelineAct = {
  key: string;
  label: string;
  name: string;
  ms?: number;
  running: boolean;
  started: number;
};

function foldTimelineRows(rows: DisplayRow[]): TimelineAct[] {
  const out: TimelineAct[] = [];
  for (const row of rows) {
    const text = row.entry.text || "";
    const key = row.entry.toolCallId || toolLineCallKey(text);
    const label = toolTimelineLabel(text);
    const name = (text.trim().match(/^([a-z][a-z0-9_]*)\b/) || [])[1] || "";
    const ms = row.entry.durationMs ?? toolLineMs(text);
    const running = !!row.entry.toolRunning;
    if (key) {
      const prev = out.find((act) => act.key === key);
      if (prev) {
        if (ms != null) prev.ms = ms;
        prev.running = running;
        if (label.length > prev.label.length) prev.label = label;
        if (name) prev.name = name;
        continue;
      }
    }
    out.push({
      key: key || `${row.entry.id}-${row.sourceIndex}`,
      label,
      name,
      ms,
      running,
      started: row.entry.ts,
    });
  }
  return out;
}

function toolGroupIsCurrent(rows: DisplayRow[], entries: ChatEntry[]): boolean {
  const lastId = rows[rows.length - 1]?.entry.id;
  if (lastId == null) return false;
  const idx = entries.findIndex((e) => e.id === lastId);
  if (idx < 0) return true;
  for (let i = idx + 1; i < entries.length; i += 1) {
    if (entries[i].role === "user") return false;
  }
  return true;
}

const TOOL_TIMELINE_WINDOW = 3;

function ToolCallTree({ rows, live }: { rows: DisplayRow[]; live?: boolean }) {
  const busy = usePmChatStore((s) => s.busy);
  const postStop = usePmChatStore((s) => s.postStop);
  const timeline = isChromeChatHost();
  const active = !!live && busy;
  const [open, setOpen] = useState(active);
  const [now, setNow] = useState(() => Date.now());
  const folderHint = rows[0]?.folderHint;
  const treeRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const wasActive = useRef(active);
  const linkifyKey = rows.map((r) => r.entry.text || "").join("\n");
  const acts = foldTimelineRows(rows);
  const n = timeline ? acts.length : rows.length;
  const clipped = acts.length > TOOL_TIMELINE_WINDOW;
  const liveActs = clipped ? acts.slice(acts.length - TOOL_TIMELINE_WINDOW) : acts;

  useLayoutEffect(() => {
    const el = treeRef.current;
    if (el) linkifyLocalPathsInDom(el, folderHint);
  }, [linkifyKey, folderHint]);

  useEffect(() => {
    if (active) setOpen(true);
    else if (wasActive.current) setOpen(false);
    wasActive.current = active;
  }, [active]);

  useEffect(() => {
    if (!active || !open) return;
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [active, open]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !open || active) return;
    el.scrollTop = el.scrollHeight;
  }, [open, active, n, linkifyKey]);

  const renderAct = (row: TimelineAct) => {
    const running = active && row.running;
    const ms = row.running && active
      ? formatToolDuration(Math.max(0, now - row.started))
      : formatToolDuration(row.ms);
    return (
      <div key={row.key} className="pm-tool-tl-row">
        <span className={`pm-tool-tl-dot${running ? " pm-tool-tl-dot--run" : ""}`} aria-hidden />
        <span className="min-w-0 flex-1 truncate text-[11px] leading-tight text-slate-700 dark:text-slate-300">
          {row.label}
        </span>
        {ms ? (
          <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-500">{ms}</span>
        ) : null}
        {running ? <BubbleStopButton onStop={row.name === "speak" ? composerSpeakStop : postStop} /> : null}
      </div>
    );
  };

  return (
    <div className="pm-bubble-row" data-role="tool">
      <div ref={treeRef} className="pm-bubble pm-bubble--tool group min-w-0">
        <button
          type="button"
          className="flex w-full cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 py-0.5 text-left text-[11px] leading-tight text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <span className={`text-[9px] leading-none text-slate-400 transition-transform dark:text-slate-500 ${open ? "rotate-90" : ""}`}>
            ▶
          </span>
          <span className="font-mono tabular-nums">
            {timeline || active ? t("toolTimelineCount", { n: acts.length }) : t("toolCallTreeCount", { n })}
          </span>
        </button>
        {open && active ? (
          <div className={`pm-tool-timeline pm-tool-timeline--live${clipped ? " pm-tool-timeline--clip" : ""}`}>
            {liveActs.map(renderAct)}
          </div>
        ) : null}
        {open && !active && timeline ? (
          <div ref={scrollerRef} className="pm-tool-timeline pm-scroll">
            {acts.map(renderAct)}
          </div>
        ) : null}
        {open && !active && !timeline ? (
          <div ref={scrollerRef} className="pm-tool-timeline pm-scroll">
            {rows.map((row) => (
              <ToolCallBubble
                key={`${row.entry.id}-${row.sourceIndex}`}
                entry={row.entry}
                inTimeline
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ShellOutputBubble({ entry }: { entry: ChatEntry }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const postStop = usePmChatStore((s) => s.postStop);
  const out = entry.shellOutput;
  const cmd = entry.runCommand || "";
  const active = !!entry.runActive;
  const exitCode = entry.runExitCode;
  const durMs = entry.runDurationMs;

  const hasOutput = out && (out.stdout + out.stderr).trim().length > 0;
  const hasStderr = out && !!out.stderr.trim();
  const toggleOpen = () => {
    if (hasOutput) setOpen((v) => !v);
  };

  const handleCopy = (e: MouseEvent) => {
    e.stopPropagation();
    if (!cmd) return;
    void copyTextToClipboard(cmd).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const statusBadge = active
    ? null
    : exitCode !== undefined
      ? exitCode === 0
        ? <span className="ml-2 text-[10px] text-emerald-600 dark:text-emerald-400/80">exit 0</span>
        : <span className="ml-2 text-[10px] text-red-600 dark:text-red-400/80">exit {exitCode}</span>
      : null;

  const durationBadge = !active && durMs != null && durMs > 0
    ? <span className="ml-1.5 text-[10px] text-slate-500">{durMs < 1000 ? `${durMs}ms` : `${(durMs / 1000).toFixed(1)}s`}</span>
    : null;

  return (
    <div className="min-w-0">
      <div
        role="button"
        tabIndex={0}
        onClick={toggleOpen}
        onKeyDown={(ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            toggleOpen();
          }
        }}
        className="flex w-full items-center gap-1.5 py-0.5 text-left"
      >
        <span className={`text-[10px] text-slate-400 transition-transform dark:text-slate-500 ${open ? "rotate-90" : ""} ${!hasOutput ? "opacity-30" : ""}`}>
          ▶
        </span>

        {active && (
          <span className="inline-block h-3 w-3 flex-shrink-0 animate-spin rounded-full border-2 border-slate-300 border-t-blue-500 dark:border-slate-600 dark:border-t-blue-400" />
        )}

        <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-700 dark:text-slate-300">
          {cmd || "(shell)"}
        </code>

        {statusBadge}
        {durationBadge}

        {active ? <BubbleStopButton onStop={postStop} /> : null}

        {cmd && (
          <button
            type="button"
            onClick={(ev) => { ev.stopPropagation(); handleCopy(ev); }}
            className="ml-1 flex-shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors dark:hover:bg-slate-700/70 dark:hover:text-slate-200"
            title={copied ? "Copied" : "Copy command"}
          >
            {copied ? (
              <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M20 6L9 17l-5-5" />
              </svg>
            ) : (
              <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
                <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
              </svg>
            )}
          </button>
        )}
      </div>

      {open && hasOutput && out && (
        <pre className="mt-1 max-h-60 overflow-y-auto pm-scroll whitespace-pre-wrap break-all pl-4 font-mono text-[11px] leading-snug text-slate-600 dark:text-slate-400">
          {out.stdout}
          {hasStderr ? (
            <span className="text-red-600 dark:text-red-400">{out.stderr}</span>
          ) : null}
        </pre>
      )}
    </div>
  );
}

function thinkingEntryIsLive(entries: ChatEntry[], sourceIndex: number, busy: boolean): boolean {
  if (!busy) return false;
  for (let i = sourceIndex + 1; i < entries.length; i += 1) {
    const r = entries[i].role;
    if (r === "user") return false;
    if (r === "assistant" && (entries[i].text || "").trim().length > 0) return false;
  }
  return true;
}

function ThinkingCollapsible({ entry, live }: { entry: ChatEntry; live?: boolean }) {
  const blocks = entry.thinkingBlocks?.length
    ? entry.thinkingBlocks
    : entry.text
      ? [entry.text]
      : [];
  const last = blocks[blocks.length - 1] ?? "";
  const preview = last.replace(/\s+/g, " ").trim();
  const previewShort = preview.length > 120 ? `${preview.slice(0, 117)}…` : preview;
  const hasBody = blocks.some((b) => b.trim().length > 0);
  const active = !!live && hasBody;
  // Auto-open only while actively thinking; auto-collapse once assistant output
  // starts or the run finishes, unless the user explicitly toggled it.
  const [open, setOpen] = useState(active);
  const userToggledRef = useRef(false);
  const wasActiveRef = useRef(active);
  const bodyRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const contentSig = `${blocks.length}:${last.length}:${last.slice(-48)}`;

  const setOpenFromUser = (next: boolean) => {
    userToggledRef.current = true;
    setOpen(next);
    if (next) stickToBottomRef.current = true;
  };

  useEffect(() => {
    if (active && !userToggledRef.current) {
      setOpen(true);
    } else if (!active && wasActiveRef.current && !userToggledRef.current) {
      setOpen(false);
    }
    wasActiveRef.current = active;
  }, [active]);

  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el || !open || !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [open, contentSig]);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el || !open) return;
    const onScroll = () => {
      stickToBottomRef.current =
        el.scrollHeight - el.scrollTop - el.clientHeight <= 48;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [open]);

  return (
    <div className="min-w-0">
      <div
        role="button"
        tabIndex={0}
        onClick={() => hasBody && setOpenFromUser(!open)}
        onKeyDown={(ev) => {
          if (!hasBody) return;
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            setOpenFromUser(!open);
          }
        }}
        className={`flex w-full items-center gap-1.5 py-0.5 text-left ${hasBody ? "cursor-pointer" : ""}`}
      >
        <span className={`text-[9px] leading-none text-slate-400 transition-transform dark:text-slate-500 ${open ? "rotate-90" : ""} ${!hasBody ? "opacity-30" : ""}`}>
          ▶
        </span>
        {active ? (
          <span className="pm-tool-tl-dot pm-tool-tl-dot--run" aria-hidden />
        ) : null}
        <span className="shrink-0 text-[11px] leading-tight text-slate-500 dark:text-slate-400">
          Thinking
        </span>
        {blocks.length > 1 ? (
          <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500">×{blocks.length}</span>
        ) : null}
        {!open && previewShort ? (
          <span className="min-w-0 flex-1 truncate text-[11px] italic text-slate-400 dark:text-slate-500">
            {previewShort}
          </span>
        ) : null}
      </div>
      {open && hasBody ? (
        <div
          ref={bodyRef}
          className="pm-thinking-body pm-scroll"
        >
          {blocks.map((block, i) => (
            <div
              key={i}
              className="pm-thinking-block"
            >
              {block}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function TranscriptRow({
  e,
  busy,
  lastUserId,
  i18nRev,
  entries,
  sourceIndex,
  folderHint,
  nowMs,
  showTrace,
}: {
  e: ChatEntry;
  busy: boolean;
  lastUserId: number;
  i18nRev: number;
  entries: ChatEntry[];
  sourceIndex: number;
  folderHint?: string;
  nowMs: number;
  showTrace: boolean;
}) {
  void i18nRev;
  const bubbleCls = bubbleClass(e.role);
  const isUser = e.role === "user";
  const copyText = e.text || "";
  const showCopy =
    e.role !== "tool" && e.role !== "file" && e.role !== "thinking" && e.role !== "ui"
    && (copyText.length > 0 || e.role === "user" || e.role === "assistant");
  const reportAiEnabled = usePmChatStore((s) => s.embedFeatures.reportAi);
  const showReport = reportAiEnabled && (e.role === "assistant" || e.role === "image");
  const skipChrome = e.role === "tool" || e.role === "file";
  const mdUser = e.role === "user" ? buildUserMarkdown(e) : "";
  const mdAssistant = e.role === "assistant" ? buildAssistantTurnMarkdown(entries, sourceIndex) : "";

  const userUsageHeader = e.role === "user" ? llmUsageForUserDisplay(entries, sourceIndex) : undefined;
  const showMetaTime = showTrace && typeof e.ts === "number" && Number.isFinite(e.ts);
  const metaContent =
    showTrace && (showMetaTime || userUsageHeader) ? (
      <div
        className="pm-bubble-meta flex-1 text-[11px] leading-tight tabular-nums"
      >
        {showMetaTime ? <span>{formatChatRelativeTime(e.ts!, nowMs)}</span> : null}
        {userUsageHeader ? (
          <span
            className={
              (showMetaTime ? "ml-2 " : "") +
              "text-[9px] leading-tight text-slate-500 dark:text-slate-400"
            }
            title={usageFooterLine(userUsageHeader, entries, sourceIndex)}
          >
            {usageFooterLine(userUsageHeader, entries, sourceIndex)}
          </span>
        ) : null}
      </div>
    ) : null;

  const bubbleRef = useRef<HTMLDivElement>(null);

  const openContextPath = usePmChatStore((s) => s.openContextPath);

  // Re-run linkification on the whole bubble whenever content changes
  // (covers both assistant markdown and embedded tool-call <pre> blocks)
  const linkifyKey = e.text || "";
  useLayoutEffect(() => {
    const el = bubbleRef.current;
    if (!el || e.streaming || e.role === "ui") return;
    linkifyLocalPathsInDom(el, folderHint);
  }, [linkifyKey, e.id, e.role, e.streaming, folderHint]);

  useLayoutEffect(() => {
    const el = bubbleRef.current;
    if (!el || e.role !== "assistant" || e.streaming) return;
    void highlightMarkdownCodeBlocks(el);
    addCodeBlockActions(el);
  }, [e.id, e.role, e.streaming, linkifyKey]);

  useEffect(() => {
    const el = bubbleRef.current;
    if (!el || e.role !== "assistant") return;

    const handler = (ev: globalThis.MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      const consoleBtn = target?.closest("button.pm-code-send-console") as HTMLButtonElement | null;
      if (consoleBtn && el.contains(consoleBtn)) {
        ev.preventDefault();
        ev.stopPropagation();
        const pre = consoleBtn.closest("pre");
        const code = pre?.querySelector("code");
        postCodeToConsoleDraft(code?.textContent ?? "");
        return;
      }

      const btn = target?.closest("button.pm-code-copy") as HTMLButtonElement | null;
      if (!btn || !el.contains(btn)) return;
      ev.preventDefault();
      ev.stopPropagation();

      const pre = btn.closest("pre");
      const code = pre?.querySelector("code");
      const text = code?.textContent ?? "";
      if (!text.trim()) return;

      void copyTextToClipboard(text).then(() => {
        const tip = btn.dataset.copyCode === "shell" ? "Copy command" : "Copy code";
        btn.classList.add("pm-code-copy--ok");
        btn.title = "Copied";
        btn.setAttribute("aria-label", "Copied");
        btn.innerHTML = CODE_COPIED_ICON;
        window.setTimeout(() => {
          if (!btn.isConnected) return;
          btn.classList.remove("pm-code-copy--ok");
          btn.title = tip;
          btn.setAttribute("aria-label", tip);
          btn.innerHTML = CODE_COPY_ICON;
        }, 1500);
      });
    };

    el.addEventListener("click", handler);
    return () => el.removeEventListener("click", handler);
  }, [e.id, e.role, linkifyKey]);

  useEffect(() => {
    const el = bubbleRef.current;
    if (!el) return;
    const handler = (ev: globalThis.MouseEvent) => {
      const target = ev.target as HTMLElement;
      const anchor = target.closest("a") as HTMLAnchorElement | null;
      if (!anchor || !el.contains(anchor) || anchor.classList.contains("pm-local-link")) return;
      const href = anchor.getAttribute("href") ?? "";
      if (handleSystemBrowserLinkClick(href, ev)) return;
    };
    el.addEventListener("click", handler);
    return () => el.removeEventListener("click", handler);
  }, [e.id]);

  useEffect(() => {
    const el = bubbleRef.current;
    if (!el) return;
    const handler = (ev: globalThis.MouseEvent) => {
      const target = ev.target as HTMLElement;
      const anchor = target.closest("a.pm-local-link") as HTMLAnchorElement | null;
      if (!anchor) return;
      // The generated-image widget handles its own clicks (full pathRaw via onActivate).
      // If the linkified caption text inside it is clicked, skip here to avoid a
      // duplicate openPathInternal call with just the bare filename.
      if (anchor.closest(".pm-open-generated-img")) return;
      ev.preventDefault();
      const encoded = anchor.getAttribute("data-path");
      if (!encoded) return;
      let path = decodeURIComponent(encoded);
      if (!path) return;
      // Resolve bare filenames (no path separator) against folderHint at click
      // time as a fallback — the linkifier already does this at render time but
      // folderHint may not have been available then, or the handler dep was stale.
      if (folderHint && !path.includes("\\") && !path.includes("/")) {
        path = folderHint.replace(/[\\/]+$/, "") + "\\" + path;
      }
      console.log("[pm-chat] local-link click:", { path, shift: ev.shiftKey, ctrl: ev.ctrlKey });
      openContextPath(path, ev, { gallery: "transcript" });
    };
    el.addEventListener("click", handler);
    return () => el.removeEventListener("click", handler);
  }, [openContextPath, folderHint, e.id]);

  const showSpinner = isUser && busy && e.id === lastUserId;
  const postStop = usePmChatStore((s) => s.postStop);

  let body: ReactNode;
  if (e.role === "assistant" && e.assistantKind === "voice_ack") {
    // Filler acknowledgment ("Okay.", "one moment") the voice model utters while a
    // delegated agent runs. Not a real answer — render as a compact dimmed line so
    // it doesn't read as a second assistant turn.
    body = (
      <div className="pm-body text-xs italic text-slate-400 opacity-60 dark:text-slate-500">
        {e.text || ""}
      </div>
    );
  } else if (e.role === "assistant") {
    // Delegated-agent answers arrive prefixed with "[agent] " (from the realtime
    // agent-event bridge) or tagged assistantKind="agent". The voice model already
    // speaks a spoken readback of the same result, so render the printed agent
    // answer as dimmed secondary activity (not a second full assistant answer) —
    // while keeping its markdown detail (e.g. a file listing table) intact.
    const rawText = e.text || "";
    // Host prefixes streamed answers with "[run-name] " (often a timestamp). Strip for
    // markdown so opening fences aren't glued to the prefix on the same line.
    const isAgentAnswer = e.assistantKind === "agent" || rawText.startsWith("[agent] ");
    const asstUsage = llmUsageForAssistantDisplay(entries, sourceIndex, e);
    body = (
      <div className="min-w-0">
        {isAgentAnswer ? (
          <div className="mb-1 inline-flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            agent
          </div>
        ) : null}
        <AssistantMarkdownBody
          text={rawText}
          streaming={e.streaming}
          folderHint={folderHint}
          className={
            "pm-body pm-md" +
            (isAgentAnswer
              ? " border-l-2 border-slate-300/70 pl-2 text-slate-500 opacity-80 dark:border-slate-600/60 dark:text-slate-400"
              : "")
          }
          aria-live={e.streaming ? "polite" : undefined}
          aria-busy={e.streaming ? true : undefined}
        />
        {showTrace && asstUsage ? (
          <div
            className="mt-1 text-[9px] leading-snug text-slate-500 tabular-nums select-none dark:text-slate-500"
            title={usageFooterLine(asstUsage, entries, sourceIndex)}
          >
            {usageFooterLine(asstUsage, entries, sourceIndex)}
          </div>
        ) : null}
      </div>
    );
  } else if (e.role === "image") {
    body = (
      <div>
        <GeneratedImageRow pathRaw={e.text || ""} />
      </div>
    );
  } else if (e.role === "shell") {
    body = <ShellOutputBubble entry={e} />;
  } else if (e.role === "tool" || e.role === "file") {
    body = <ToolCallBubble entry={e} />;
  } else if (e.role === "thinking") {
    body = <ThinkingCollapsible entry={e} live={thinkingEntryIsLive(entries, sourceIndex, busy)} />;
  } else if (e.role === "consent") {
    body = <ConsentRequestInline entry={e} />;
  } else if (e.role === "ask") {
    body = <AskUserInline entry={e} />;
  } else if (e.role === "ui") {
    body = PM_A2UI_ENABLED && e.ui ? (
      <Suspense fallback={<div className="pm-a2ui-fallback">Loading UI…</div>}>
        <LazyGenerativeUIInline ui={e.ui} fallback={e.text} entryId={e.id} />
      </Suspense>
    ) : (
      <div className="pm-a2ui-fallback">{e.ui?.fallback || e.text || "(interactive UI)"}</div>
    );
  } else if (e.role === "user") {
    const refs = e.contextPaths?.filter((x) => x.trim()) ?? [];
    const outs = e.resultPaths?.filter((x) => x.trim()) ?? [];
    const fh = e.folderHint?.trim();
    const ctxSig = promptContextSig(fh || "", refs);
    const contextChanged = Boolean(ctxSig) && ctxSig !== precedingUserContextSig(entries, sourceIndex);
    const showRefs = contextChanged && refs.length > 0;
    const showCwd = contextChanged && Boolean(fh);
    const showOuts = outs.length > 0;
    const openFolder = () => {
      if (!fh) return;
      if (hasWebProviderHost()) postHost({ kind: "openFolderInExplorer", path: fh });
    };
    const picked = e.selectedText?.trim() ?? "";
    body = (
      <div className="flex min-w-0 flex-col gap-0">
        {picked ? (
          <div className="mb-1 flex min-w-0 items-center gap-1.5" title={picked}>
            <span className="shrink-0 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-800 dark:bg-violet-950 dark:text-violet-200">
              {t("selectedTextPill")}
            </span>
            <span className="min-w-0 truncate text-xs text-slate-600 dark:text-slate-300">{selectedTextPreview(picked)}</span>
          </div>
        ) : null}
        <div className="flex min-w-0 items-start gap-2">
          <div className="pm-body pm-body-user min-w-0 flex-1 whitespace-pre-wrap"><UserTextWithPills text={e.text ?? ""} /></div>
        </div>
        {showRefs || showOuts || showCwd ? (
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
            {showRefs ? <UserMessageContextPills paths={refs} variant="context" /> : null}
            {showOuts ? <UserMessageContextPills paths={outs} variant="result" /> : null}
            {showCwd ? (
              <button
                type="button"
                className="inline-flex min-w-0 max-w-[12rem] items-center gap-1 text-left font-mono text-[10px] leading-tight text-slate-500 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-500 dark:hover:text-slate-200"
                title={`${t("folderChipExplorerTip")}: ${fh}`}
                disabled={!hasWebProviderHost()}
                onClick={openFolder}
              >
                <span className="pm-tool-rail" aria-hidden>└</span>
                <span className="min-w-0 truncate">{folderDisplayName(fh)}</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  } else if (e.role === "system") {
    body = (
      <div className={`pm-body ${bodyClassFor(e.role)}`}>
        {textWithHttpLinks(e.text || "")}
      </div>
    );
  } else {
    const cls = bodyClassFor(e.role);
    const toolBody =
      e.role === "tool" && (e.text || "").includes(REPLICATE_URL_SUFFIX)
        ? toolTextWithOptionalReplicateLink(e.text || "")
        : e.text;
    body = (
      <div className={`pm-body ${cls}`}>
        {toolBody}
      </div>
    );
  }

  const deleteEntry = usePmChatStore((s) => s.deleteEntry);
  const [reportOpen, setReportOpen] = useState(false);

  const isInlineMeta = e.role === "thinking" || e.role === "shell" || e.role === "tool" || e.role === "file";
  const showTraceMeta = Boolean(showTrace && !isInlineMeta && metaContent);
  const showHeaderBar = !skipChrome && (showSpinner || showTraceMeta);
  const rowActions = skipChrome ? null : (
    <div className="flex flex-shrink-0 items-center gap-0.5">
      {showCopy ? (
        <BubbleCopyButton
          text={copyText}
          markdown={(e.role === "user" ? mdUser : e.role === "assistant" ? mdAssistant : "") || undefined}
          tone={copyTone(e.role)}
        />
      ) : null}
      {showReport ? (
        <button
          type="button"
          className="pm-bubble-report"
          title={t("reportAiOutput")}
          aria-label={t("reportAiOutput")}
          onClick={() => setReportOpen(true)}
        >
          <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
            <path d="M4 22V15" />
          </svg>
        </button>
      ) : null}
      <button
        type="button"
        className="pm-bubble-delete"
        title="Delete message"
        onClick={() => deleteEntry(e.id)}
      >
        <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M18 6L6 18M6 6l12 12" />
        </svg>
      </button>
    </div>
  );

  return (
    <div className={`pm-bubble-row${isUser ? " pm-bubble-row--user" : ""}`} data-id={e.id} data-role={e.role}>
      {reportOpen ? (
        <ReportAiDialog
          text={reportOutputText(e)}
          files={collectReportArtifacts(entries, sourceIndex)}
          onClose={() => setReportOpen(false)}
        />
      ) : null}
      <div ref={bubbleRef} className={`pm-bubble group ${bubbleCls}${showSpinner ? " pm-bubble--working" : ""}${showReport && !showHeaderBar ? " pr-5" : ""}`}>
        {showHeaderBar ? (
          <div className={`flex min-w-0 items-center gap-1.5 ${isInlineMeta ? "mb-0" : "mb-0.5"}`}>
            {showSpinner ? (
              <div className="flex flex-shrink-0 items-center gap-0.5">
                <span
                  className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-300/60 border-t-blue-500 dark:border-blue-500/40 dark:border-t-blue-400"
                  role="status"
                  aria-label={t("ariaWorking")}
                />
                <BubbleStopButton onStop={postStop} />
              </div>
            ) : null}
            <div className="min-w-0 flex-1">
              {showTraceMeta ? metaContent : null}
            </div>
            {rowActions}
          </div>
        ) : rowActions ? (
          <div className={`absolute top-0 right-0 z-10 ${showReport ? "" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"}`}>
            {rowActions}
          </div>
        ) : null}
        {body}
      </div>
    </div>
  );
}

function scrollTranscriptToBottom(container: HTMLElement) {
  // Prefer scrollTop over scrollIntoView — the latter can fight user wheel
  // input and scroll unexpected ancestors while streaming.
  container.scrollTop = container.scrollHeight;
}

function scheduleScrollTranscriptToBottom(
  container: HTMLElement,
  shouldFollow?: () => boolean,
) {
  const run = () => {
    if (shouldFollow && !shouldFollow()) return;
    scrollTranscriptToBottom(container);
  };
  run();
  requestAnimationFrame(() => {
    run();
    requestAnimationFrame(run);
  });
}

function isNearTranscriptBottom(container: HTMLElement, thresholdPx = 96): boolean {
  return container.scrollHeight - container.scrollTop - container.clientHeight <= thresholdPx;
}

export function ChatTranscript() {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  const entries = usePmChatStore((s) => s.entries);
  const showToolCalls = usePmChatStore((s) => s.showToolCalls);
  const busy = usePmChatStore((s) => s.busy);
  const filmstripShown = usePmChatStore((s) => computeFilmstripShown(s));
  const ref = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  // Realtime turns land out of order in `entries` (STT finalises after the reply
  // streams); reorder by seqId once here so display rows, sourceIndex lookups and
  // the entries prop all share one consistent ordering.
  const orderedEntries = useMemo(() => orderBySeqId(entries), [entries]);
  const lastUserId = useMemo(() => lastUserEntryId(orderedEntries), [orderedEntries]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!showToolCalls) return;
    setNowMs(Date.now());
  }, [entries, i18nRev, showToolCalls]);

  useEffect(() => {
    if (!showToolCalls) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [showToolCalls]);

  const displayRows = useMemo(() => {
    let rows = dedupeToolRowsInTurn(buildDisplayRows(orderedEntries));
    if (!showToolCalls) {
      rows = rows.filter(
        (row) => row.entry.role !== "tool" && row.entry.role !== "file" && row.entry.role !== "shell",
      );
    }
    if (isChromeChatHost()) {
      rows = rows.filter((row) => {
        const text = row.entry.text || "";
        if (row.entry.role === "tool" && /^\s*speak\b/i.test(text)) return false;
        if (row.entry.role === "assistant" && /^\s*speaking(?:\s+it)?(?:\s+now)?[.!…]*\s*$/i.test(text)) return false;
        return true;
      });
    }
    return rows;
  }, [orderedEntries, showToolCalls]);
  const displayBlocks = useMemo(() => groupToolRows(displayRows), [displayRows]);

  const followBottom = () => stickToBottomRef.current;

  // New user turn: re-stick and jump to the latest content.
  useLayoutEffect(() => {
    stickToBottomRef.current = true;
    const el = ref.current;
    if (el) scheduleScrollTranscriptToBottom(el, followBottom);
  }, [lastUserId]);

  // Run start: pin to bottom once. Do not keep re-sticking on stream updates —
  // that fights the user when they scroll up to read earlier tool/assistant text.
  useLayoutEffect(() => {
    if (!busy) return;
    stickToBottomRef.current = true;
    const el = ref.current;
    if (el) scheduleScrollTranscriptToBottom(el, followBottom);
  }, [busy]);

  // Streaming / tool rows: follow only while the user is still near the bottom.
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && stickToBottomRef.current) scheduleScrollTranscriptToBottom(el, followBottom);
  }, [displayRows]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && stickToBottomRef.current) scheduleScrollTranscriptToBottom(el, followBottom);
  }, [filmstripShown]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      stickToBottomRef.current = isNearTranscriptBottom(el);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const el = ref.current;
    const content = contentRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (stickToBottomRef.current) scrollTranscriptToBottom(el);
    });
    ro.observe(el);
    if (content) ro.observe(content);
    return () => ro.disconnect();
  }, []);

  const empty = displayRows.length === 0;

  if (empty) {
    return (
      <div
        id="pm-transcript"
        ref={ref}
        className="pm-scroll flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto scroll-pb-4 p-4"
        role="log"
        aria-label={t("transcriptAria")}
      >
        {/* flex-1 spacer so the scroll pane consumes column space; composer stays at column bottom */}
        <div className="min-h-0 min-w-0 flex-1" aria-hidden />
      </div>
    );
  }

  return (
    <div
      id="pm-transcript"
      ref={ref}
      className="pm-scroll flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto scroll-pb-4 p-4"
      role="log"
      aria-label={t("transcriptAria")}
    >
      <div ref={contentRef} className="flex min-h-0 min-w-0 flex-col gap-0 pb-2 sm:pb-3">
        {displayBlocks.map((block) =>
          block.kind === "tools" ? (
            <ToolCallTree
              key={`tools-${block.rows[0].entry.id}`}
              rows={block.rows}
              live={toolGroupIsCurrent(block.rows, orderedEntries)}
            />
          ) : (
            <TranscriptRow
              key={`${block.row.entry.id}-${block.row.sourceIndex}`}
              e={block.row.entry}
              busy={busy}
              lastUserId={lastUserId}
              i18nRev={i18nRev}
              entries={orderedEntries}
              sourceIndex={block.row.sourceIndex}
              folderHint={block.row.folderHint}
              nowMs={nowMs}
              showTrace={showToolCalls}
            />
          ),
        )}
      </div>
    </div>
  );
}
