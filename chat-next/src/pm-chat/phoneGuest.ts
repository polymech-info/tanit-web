/**
 * Same-origin phone guest host. The pair page stores the tn1_ token in
 * sessionStorage. This module never writes that token to a log.
 */

import type { ChatPresetRow } from "@pm/shared/providers/types";

import { isWebChatHost } from "./chatHost";
import { GUEST_TOKEN_KEY, readGuestPairSecret } from "./guestPair";
import { registerWebChatTransport, type WebChatStreamHandlers } from "./webHost";

const TOKEN_KEY = GUEST_TOKEN_KEY;

function guestToken(): string {
  try {
    return String(sessionStorage.getItem(TOKEN_KEY) || "").trim();
  } catch {
    return "";
  }
}

function isPairPath(pathname: string): boolean {
  return pathname.endsWith("/pair") || pathname.endsWith("/pair.html");
}

function authHeaders(extra?: Record<string, string>): HeadersInit {
  const token = guestToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra || {}),
  };
}

async function readError(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  try {
    const json = JSON.parse(text);
    const msg = json?.error?.message || json?.error || json?.message;
    if (msg) return String(msg);
  } catch {
    /* body is not JSON */
  }
  return text ? text.slice(0, 300) : `HTTP ${res.status}`;
}

async function streamChat(
  body: Record<string, unknown>,
  handlers?: WebChatStreamHandlers,
): Promise<{ text: string; events?: Array<{ type: string; data: Record<string, unknown> }> }> {
  const session =
    body.tanit && typeof body.tanit === "object" && !Array.isArray(body.tanit)
      ? String((body.tanit as { session_id?: unknown }).session_id || "")
      : "";
  const res = await fetch("/v1/chat/completions", {
    method: "POST",
    headers: authHeaders({
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      ...(session ? { "X-Tanit-Session": session } : {}),
    }),
    body: JSON.stringify({ ...body, stream: true }),
    signal: handlers?.signal,
  });
  if (!res.ok) {
    const message = await readError(res);
    if (res.status === 403 && /not granted/i.test(message)) {
      setGuestWaitBanner(true);
      throw new Error("Waiting for the phone owner to allow Chat.");
    }
    throw new Error(message);
  }
  if (!res.body) throw new Error("No response body from this phone");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let text = "";
  const events: Array<{ type: string; data: Record<string, unknown> }> = [];

  const flush = (block: string) => {
    const lines = block.split(/\r?\n/);
    let dataLines: string[] = [];
    let ev = "";
    for (const line of lines) {
      if (line.startsWith("event:")) ev = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) return;
    const raw = dataLines.join("\n").trim();
    if (!raw || raw === "[DONE]") return;
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    if (data?.error) {
      const err = data.error as { message?: string } | string;
      throw new Error(typeof err === "string" ? err : String(err?.message || "agent_error"));
    }
    const dataTypeRaw = typeof data?.type === "string" ? String(data.type) : "";
    const dataType = dataTypeRaw.startsWith("tanit.") ? dataTypeRaw.slice(6) : dataTypeRaw;
    const evType = ev.startsWith("tanit.") ? ev.slice(6) : ev;
    const type = dataType || evType || (data?.object === "chat.completion.chunk" ? "chunk" : "data");
    const isTanit =
      data?.object === "tanit.event" ||
      ev.startsWith("tanit.") ||
      dataType === "tool_call" ||
      dataType === "tool_result" ||
      dataType === "thinking" ||
      dataType === "consent" ||
      dataType === "ask";
    if (isTanit) {
      events.push({ type, data });
      handlers?.onEvent?.({ type, data });
      return;
    }
    const delta = (data?.choices as Array<{ delta?: { content?: string } }> | undefined)?.[0]?.delta
      ?.content;
    if (typeof delta === "string" && delta) {
      text += delta;
      handlers?.onText?.(delta);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let sep: number;
    while ((sep = buf.search(/\r?\n\r?\n/)) !== -1) {
      const block = buf.slice(0, sep);
      buf = buf.slice(sep).replace(/^\r?\n\r?\n/, "");
      flush(block);
    }
  }
  if (buf.trim()) flush(buf);
  return { text, events };
}

function waitingForOwner(res: Response, body: unknown): boolean {
  const json = body && typeof body === "object" ? (body as { code?: unknown; error?: unknown }) : {};
  const code = String(json.code || "");
  const err = json.error;
  const message = typeof err === "string" ? err : String((err as { message?: unknown } | undefined)?.message || "");
  if (res.status === 404 && (code === "ENOTFOUND" || /not on this device/i.test(message))) return true;
  if (res.status !== 403) return false;
  return code === "ENETWORK" || code === "EGRANT" || /not granted/i.test(message);
}

function setGuestWaitBanner(show: boolean): void {
  const id = "tanit-guest-wait";
  const existing = document.getElementById(id);
  if (!show) {
    existing?.remove();
    return;
  }
  if (existing) return;
  const bar = document.createElement("div");
  bar.id = id;
  bar.setAttribute("role", "status");
  bar.textContent = "Waiting for the phone owner to allow Chat.";
  bar.style.cssText =
    "position:sticky;top:0;z-index:20;padding:10px 14px;font:14px/1.4 system-ui,sans-serif;background:#1f2937;color:#f9fafb;";
  document.body.prepend(bar);
}

async function watchGuestReady(): Promise<void> {
  for (;;) {
    try {
      const res = await fetch("/v1/models", { headers: authHeaders() });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setGuestWaitBanner(false);
        return;
      }
      setGuestWaitBanner(waitingForOwner(res, json));
    } catch {
      setGuestWaitBanner(true);
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

async function listPresets(): Promise<ChatPresetRow[]> {
  const res = await fetch("/v1/models", { headers: authHeaders() });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (waitingForOwner(res, json)) throw new Error("Waiting for the phone owner to allow Chat.");
    throw new Error(await readError(res));
  }
  const rows = Array.isArray(json?.data) ? json.data : Array.isArray(json?.presets) ? json.presets : [];
  return rows
    .map((row: Record<string, unknown>) => {
      const id = String(row?.id ?? row?.tanit_preset_id ?? "").trim();
      if (!id) return null;
      const isDefault = row?.tanit_is_default === true || row?.is_default === true;
      return { id, name: String(row?.name ?? id), isDefault, is_default: isDefault };
    })
    .filter(Boolean) as ChatPresetRow[];
}

async function getCredit(): Promise<{ spend?: number; max_budget?: number | null } | null> {
  const res = await fetch("/v1/credit", { headers: authHeaders() });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) return null;
  const data = json?.data && typeof json.data === "object" ? json.data : json;
  return {
    spend: typeof data?.spend === "number" ? data.spend : undefined,
    max_budget: typeof data?.max_budget === "number" ? data.max_budget : null,
  };
}

async function postJson(path: string, body: Record<string, unknown>): Promise<void> {
  const res = await fetch(path, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await readError(res));
}

/** Register the phone transport, or send a guest with no token to /pair. */
export function installPhoneGuestHost(): void {
  if (!isWebChatHost() || typeof window === "undefined") return;
  if (!guestToken()) {
    const next = `/pair${location.search || ""}${location.hash || ""}`;
    if (!isPairPath(location.pathname)) {
      location.replace(next);
    }
    return;
  }
  if (isPairPath(location.pathname) && !readGuestPairSecret()) {
    location.replace("/");
    return;
  }
  registerWebChatTransport({
    streamChat,
    listPresets,
    getCredit,
    postAskReply: (reply) => postJson("/v1/chat/ask", reply),
    postConsentReply: (reply) => postJson("/v1/chat/consent", reply),
  });
  void watchGuestReady();
}
