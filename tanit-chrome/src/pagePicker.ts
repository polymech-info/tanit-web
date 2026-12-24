import { serializeElement } from "@pm/shared/inspect/domTraverse";
import type { DomElementSnapshot } from "@pm/shared/inspect/domTypes";
import { formatPickedElementDraft } from "@pm/shared/inspect/pickedElementPrompt";

export type PickerMode = "selector" | "html" | "markdown" | "screenshot" | "speak";

const MODES = new Set<PickerMode>(["selector", "html", "markdown", "screenshot", "speak"]);
const BOX_ID = "tanit-picker-box";
const TOAST_ID = "tanit-picker-toast";

const PICKER_REV = 7;

type PickerApi = {
  rev: number;
  arm: (mode: string, nonce?: string) => void;
  disarm: () => void;
};

type PickerHost = Window & {
  __tanitPagePicker?: PickerApi;
  __tanitPagePickerBound?: boolean;
};

// Object fields, not top-level lets. The bundler inlines the serializer into
// the click handler and will assign through a top-level let that shares a
// minified name, which clears the nonce and drops the pick.
const picker = {
  mode: "selector" as PickerMode,
  armed: false,
  nonce: "",
};

function isPickerNode(node: Element | null): boolean {
  if (!node) return false;
  return node.id === BOX_ID || node.id === TOAST_ID || !!node.closest?.(`#${BOX_ID}, #${TOAST_ID}`);
}

function targetAt(x: number, y: number): Element | null {
  const stack = document.elementsFromPoint(x, y);
  for (const node of stack) {
    if (!isPickerNode(node)) return node;
  }
  return null;
}

function box(): HTMLDivElement {
  let el = document.getElementById(BOX_ID) as HTMLDivElement | null;
  if (el) return el;
  el = document.createElement("div");
  el.id = BOX_ID;
  el.style.cssText = [
    "position:fixed",
    "z-index:2147483646",
    "pointer-events:none",
    "border:2px solid #7c3aed",
    "background:rgba(124,58,237,0.12)",
    "border-radius:2px",
    "box-sizing:border-box",
  ].join(";");
  document.documentElement.appendChild(el);
  return el;
}

function toast(text: string): void {
  let el = document.getElementById(TOAST_ID) as HTMLDivElement | null;
  if (!el) {
    el = document.createElement("div");
    el.id = TOAST_ID;
    el.style.cssText = [
      "position:fixed",
      "left:12px",
      "bottom:12px",
      "z-index:2147483647",
      "pointer-events:none",
      "padding:6px 10px",
      "border-radius:6px",
      "background:#111827",
      "color:#f8fafc",
      "font:12px/1.3 ui-sans-serif,system-ui,sans-serif",
    ].join(";");
    document.documentElement.appendChild(el);
  }
  el.textContent = text;
  window.setTimeout(() => el?.remove(), 1400);
}

function selectorLine(element: DomElementSnapshot): string {
  const s = element.selectors;
  return s.id || s.dataTestId || s.name || s.aria || s.css || s.xpath || element.tag;
}

function textFor(element: DomElementSnapshot, picked: PickerMode): string {
  if (picked === "selector") return selectorLine(element);
  if (picked === "html") return element.html;
  if (picked === "markdown") return element.markdown;
  if (picked === "speak") return element.speakText || element.innerText || element.text;
  return "";
}

async function copyText(value: string): Promise<void> {
  await navigator.clipboard.writeText(value);
}

const COMPOSER_INSERT_MAX = 24000;

function clipComposerInsert(value: string): string {
  const text = value.trim();
  if (text.length <= COMPOSER_INSERT_MAX) return text;
  return `${text.slice(0, COMPOSER_INSERT_MAX - 1).trimEnd()}…`;
}

async function insertComposer(text: string): Promise<void> {
  const added = await new Promise<{ ok?: boolean; error?: string }>((resolve) => {
    chrome.runtime.sendMessage(
      { type: "tanit-composer-insert", nonce: picker.nonce, text },
      (reply) => {
        resolve((reply || {}) as { ok?: boolean; error?: string });
      },
    );
  });
  if (added.ok === false) throw new Error(added.error || "was not added to the chat");
}

function waitForPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => window.setTimeout(resolve, 50));
    });
  });
}

async function elementImageBlob(rect: DOMRect): Promise<Blob> {
  const image = await new Promise<string>((resolve, reject) => {
    chrome.runtime.sendMessage({ type: "captureVisibleTab", nonce: picker.nonce }, (res: { ok?: boolean; image?: string; error?: string } | undefined) => {
      const err = chrome.runtime.lastError?.message || res?.error;
      if (err || !res?.image) reject(new Error(err || "screenshot failed"));
      else resolve(res.image);
    });
  });
  const bitmap = await createImageBitmap(await (await fetch(image)).blob());
  const dpr = window.devicePixelRatio || 1;
  const sx = Math.max(0, Math.floor(rect.left * dpr));
  const sy = Math.max(0, Math.floor(rect.top * dpr));
  const sw = Math.max(1, Math.min(bitmap.width - sx, Math.ceil(rect.width * dpr)));
  const sh = Math.max(1, Math.min(bitmap.height - sy, Math.ceil(rect.height * dpr)));
  const canvas = document.createElement("canvas");
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("screenshot failed");
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("screenshot failed");
  return blob;
}

function blobBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const comma = dataUrl.indexOf(",");
      resolve(comma >= 0 ? dataUrl.slice(comma + 1) : "");
    };
    reader.onerror = () => reject(new Error("screenshot failed"));
    reader.readAsDataURL(blob);
  });
}

async function saveScreenshot(blob: Blob): Promise<string> {
  const dataBase64 = await blobBase64(blob);
  const data = await new Promise<{ ok?: boolean; path?: string; error?: string }>((resolve) => {
    chrome.runtime.sendMessage(
      { type: "tanit-import-bytes", nonce: picker.nonce, name: "screenshot.png", dataBase64 },
      (reply) => {
        const failed = chrome.runtime.lastError?.message;
        const body = (reply || {}) as { ok?: boolean; path?: string; error?: string };
        if (failed && !body.error) body.error = failed;
        resolve(body);
      },
    );
  });
  if (!data.path) throw new Error(data.error || "screenshot save failed");
  const attached = await new Promise<{ ok?: boolean; error?: string }>((resolve) => {
    chrome.runtime.sendMessage({ type: "tanit-attach-paths", nonce: picker.nonce, paths: [data.path] }, (reply) => {
      resolve((reply || {}) as { ok?: boolean; error?: string });
    });
  });
  if (attached.ok === false) throw new Error(attached.error || "screenshot was not added");
  return data.path;
}

function disarm(): void {
  picker.armed = false;
  document.getElementById(BOX_ID)?.remove();
  document.removeEventListener("mousemove", onMove, true);
  document.removeEventListener("click", onClick, true);
  document.removeEventListener("keydown", onKey, true);
}

function onMove(ev: MouseEvent): void {
  if (!picker.armed) return;
  const hit = targetAt(ev.clientX, ev.clientY);
  const frame = box();
  if (!hit) {
    frame.style.display = "none";
    return;
  }
  const rect = hit.getBoundingClientRect();
  frame.style.display = "block";
  frame.style.left = `${rect.left}px`;
  frame.style.top = `${rect.top}px`;
  frame.style.width = `${rect.width}px`;
  frame.style.height = `${rect.height}px`;
}

function onKey(ev: KeyboardEvent): void {
  if (!picker.armed || ev.key !== "Escape") return;
  ev.preventDefault();
  ev.stopPropagation();
  disarm();
  toast("Picker cancelled");
}

async function onClick(ev: MouseEvent): Promise<void> {
  if (!picker.armed) return;
  const hit = targetAt(ev.clientX, ev.clientY);
  if (!hit) return;
  ev.preventDefault();
  ev.stopPropagation();
  const picked = picker.mode;
  const rect = hit.getBoundingClientRect();
  document.getElementById(BOX_ID)?.remove();
  document.getElementById(TOAST_ID)?.remove();
  if (picked === "screenshot") await waitForPaint();
  disarm();
  try {
    if (picked === "screenshot") {
      const blob = await elementImageBlob(rect);
      await saveScreenshot(blob);
      toast("Added screenshot");
      return;
    }
    const snap = serializeElement(hit);
    if (picked === "selector" || picked === "markdown") {
      const draft = picked === "selector"
        ? formatPickedElementDraft({
          selector: selectorLine(snap),
          label: snap.ariaLabel || snap.speakText || snap.innerText || snap.tag,
          text: snap.speakText || snap.innerText || snap.text,
        })
        : clipComposerInsert(snap.markdown);
      if (!draft) {
        toast("Nothing to add");
        return;
      }
      await insertComposer(draft);
      toast("Added to chat");
      return;
    }
    const text = textFor(snap, picked).trim();
    if (!text) {
      toast("Nothing to copy");
      return;
    }
    if (picked === "speak") {
      const spoken = await new Promise<{ ok?: boolean; error?: string }>((resolve) => {
        chrome.runtime.sendMessage({ type: "tanit-speak", nonce: picker.nonce, text }, (reply) => {
          resolve((reply || {}) as { ok?: boolean; error?: string });
        });
      });
      if (spoken.ok === false) throw new Error(spoken.error || "Speak did not start");
      return;
    }
    await copyText(text);
    toast(`Copied ${picked}`);
  } catch (error) {
    toast(error instanceof Error ? error.message : "Copy failed");
  }
}

function arm(next: string, nonce?: string): void {
  if (!MODES.has(next as PickerMode)) return;
  disarm();
  picker.mode = next as PickerMode;
  picker.nonce = typeof nonce === "string" ? nonce : "";
  picker.armed = true;
  document.addEventListener("mousemove", onMove, true);
  document.addEventListener("click", onClick, true);
  document.addEventListener("keydown", onKey, true);
  toast("Click an element · Esc cancels");
}

const host = window as PickerHost;
host.__tanitPagePicker?.disarm();
host.__tanitPagePicker = { rev: PICKER_REV, arm, disarm };
if (!host.__tanitPagePickerBound) {
  host.__tanitPagePickerBound = true;
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const msg = message as { type?: string; mode?: string; nonce?: string } | null;
    if (!msg || msg.type !== "tanit-arm-picker") return;
    host.__tanitPagePicker?.arm(String(msg.mode || ""), msg.nonce);
    sendResponse({ ok: true });
  });
}
