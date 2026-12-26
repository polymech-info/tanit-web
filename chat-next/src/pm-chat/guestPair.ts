/**
 * Browser guest pairing. The secret stays in the URL fragment until this
 * module reads it. The pair token is stored in sessionStorage and is never
 * written to a log.
 */

export const GUEST_TOKEN_KEY = "tanit.guest.token";
export const GUEST_ID_KEY = "tanit.guest.id";

const PIN_RE = /^[0-9a-f]{64}$/;
const ID_RE = /^web-[A-Za-z0-9._:-]{1,60}$/;

export function guestPairPin(): string {
  try {
    return (new URLSearchParams(location.search).get("fp") || "").trim().toLowerCase();
  } catch {
    return "";
  }
}

export function readGuestPairSecret(): string {
  try {
    const hash = new URLSearchParams((location.hash || "").replace(/^#/, ""));
    return (hash.get("secret") || "").trim();
  } catch {
    return "";
  }
}

export function hideGuestPairSecret(pin: string): void {
  try {
    const params = new URLSearchParams(location.search);
    if (pin && !params.get("fp")) params.set("fp", pin);
    const query = params.toString();
    history.replaceState(null, "", location.pathname + (query ? "?" + query : ""));
  } catch {
    /* ignore */
  }
}

export function guestPairReady(pin: string, secret: string): boolean {
  return PIN_RE.test(pin) && secret.length > 0;
}

export function readGuestToken(): string {
  try {
    return String(sessionStorage.getItem(GUEST_TOKEN_KEY) || "").trim();
  } catch {
    return "";
  }
}

export function clearGuestToken(): void {
  try {
    sessionStorage.removeItem(GUEST_TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

export function storeGuestToken(token: string): void {
  sessionStorage.setItem(GUEST_TOKEN_KEY, token);
}

function idKey(pin: string): string {
  return pin ? GUEST_ID_KEY + "." + pin : GUEST_ID_KEY;
}

function validGuestId(value: string | null): value is string {
  return ID_RE.test(value || "");
}

export function guestDeviceId(pin: string): string {
  const key = idKey(pin);
  try {
    const held = localStorage.getItem(key) || sessionStorage.getItem(GUEST_ID_KEY);
    if (validGuestId(held)) {
      localStorage.setItem(key, held);
      sessionStorage.setItem(GUEST_ID_KEY, held);
      return held;
    }
  } catch {
    /* ignore */
  }
  const raw = Array.from(crypto.getRandomValues(new Uint8Array(12)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const id = "web-" + raw;
  try {
    localStorage.setItem(key, id);
    sessionStorage.setItem(GUEST_ID_KEY, id);
  } catch {
    /* ignore */
  }
  return id;
}

export type GuestPairResult =
  | { ok: true }
  | { ok: false; error: string };

export async function postGuestPair(input: {
  secret: string;
  pin: string;
  deviceName: string;
  failed: string;
  pinMismatch: string;
  unreachable: string;
}): Promise<GuestPairResult> {
  try {
    const res = await fetch("/v1/lan/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: input.secret,
        device_id: guestDeviceId(input.pin),
        device_name: input.deviceName.trim() || "Browser",
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.token) {
      const err = json?.error;
      const message = typeof err === "string" ? err : err?.message;
      return { ok: false, error: message ? String(message) : input.failed.replace("{status}", String(res.status)) };
    }
    if (json.fingerprint && String(json.fingerprint).toLowerCase() !== input.pin) {
      return { ok: false, error: input.pinMismatch };
    }
    storeGuestToken(String(json.token));
    return { ok: true };
  } catch {
    return { ok: false, error: input.unreachable };
  }
}
