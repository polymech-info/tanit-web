import type { DismissCandidate, PageModelPurpose, PageModelZoneKind } from "./types";

export function purposeFor(el: Element, kind: PageModelZoneKind): PageModelPurpose {
  const blob = [
    el.getAttribute("aria-label") || "",
    el.getAttribute("data-purpose") || "",
    el.id || "",
    el.className?.toString?.() || "",
    el.textContent?.slice(0, 160) || "",
  ]
    .join(" ")
    .toLowerCase();
  if (/promo|advert|newsletter|subscribe|offer|deal|limited-time/.test(blob)) return "promotion";
  if (/cookie|consent|privacy|gdpr|accept all/.test(blob)) return "consent";
  if (/sign.?in|log.?in|password|auth|otp|2fa/.test(blob)) return "authentication";
  if (/confirm|are you sure|ok to continue/.test(blob)) return "confirmation";
  if (/chat|messenger|intercom|support/.test(blob)) return "support-chat";
  if (/notify|notification|toast|alert/.test(blob)) return "notification";
  if (kind === "dialog") return "confirmation";
  if (kind === "form") return "form";
  if (kind === "banner" || kind === "rail") return "navigation";
  return "unknown";
}

export function classifyKind(el: Element): PageModelZoneKind {
  const role = (el.getAttribute("role") || "").toLowerCase();
  const tag = el.tagName.toLowerCase();
  if (tag === "dialog" || role === "dialog" || role === "alertdialog" || el.getAttribute("aria-modal") === "true") {
    return "dialog";
  }
  if (el.getAttribute("data-page-model") === "overlay") return "dialog";

  const style = getComputedStyle(el);
  const fixed = style.position === "fixed" || style.position === "sticky";
  const r = el.getBoundingClientRect();
  const vw = Math.max(1, innerWidth);
  const vh = Math.max(1, innerHeight);
  const cov = (r.width * r.height) / (vw * vh);
  const z = Number.parseInt(style.zIndex || "0", 10) || 0;

  if (fixed && cov > 0.35 && z >= 10) return "dialog";
  if (fixed && r.height < vh * 0.28 && r.width > vw * 0.5 && (r.top < 8 || r.bottom > vh - 8)) {
    return "banner";
  }
  if (fixed && r.width < vw * 0.35 && r.height > vh * 0.4) return "rail";
  // Do not treat <main>/<body> as form just because a form is nested inside.
  if (tag === "form") return "form";
  if (
    tag !== "main" &&
    tag !== "body" &&
    tag !== "html" &&
    el.querySelector(":scope > form") &&
    el.querySelectorAll("input,select,textarea").length >= 2
  ) {
    return "form";
  }
  if (role === "list" || role === "table" || role === "grid" || tag === "table") return "collection";
  if (role === "region" || tag === "section" || tag === "main" || tag === "aside") return "region";
  return "unknown";
}

export function isOverlayCandidate(el: Element): boolean {
  if (el.hasAttribute("hidden")) return false;
  const style = getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  const kind = classifyKind(el);
  if (kind === "dialog" || kind === "banner" || kind === "rail") return true;
  if (el instanceof HTMLDialogElement) return el.open;
  return false;
}

export function dismissCandidates(root: Element, refFor: (el: Element) => string): DismissCandidate[] {
  const out: DismissCandidate[] = [];
  const buttons = root.querySelectorAll(
    'button, [role="button"], a[href], input[type="button"], input[type="submit"]',
  );
  for (const btn of Array.from(buttons)) {
    if (!(btn instanceof Element) || !btn.isConnected) continue;
    const name = (
      btn.getAttribute("aria-label") ||
      (btn instanceof HTMLElement ? btn.innerText : "") ||
      btn.getAttribute("title") ||
      ""
    )
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 48);
    const lower = name.toLowerCase();
    if (!name) continue;
    if (
      /^(close|dismiss|no thanks|not now|×|x|got it|maybe later)$/i.test(name) ||
      /close|dismiss|no thanks|not now|reject|decline/.test(lower)
    ) {
      out.push({
        ref: refFor(btn),
        name,
        confidence: /close|dismiss|×/.test(lower) ? 0.95 : 0.8,
      });
    }
    if (out.length >= 3) break;
  }
  return out;
}

export function computeBlocking(el: Element): boolean {
  if (el.getAttribute("aria-modal") === "true") return true;
  if (el instanceof HTMLDialogElement && el.open) return true;
  if (el.getAttribute("data-page-model") === "overlay") return true;
  const style = getComputedStyle(el);
  if (style.position !== "fixed" && style.position !== "sticky") return false;
  const r = el.getBoundingClientRect();
  const cov = (r.width * r.height) / Math.max(1, innerWidth * innerHeight);
  const z = Number.parseInt(style.zIndex || "0", 10) || 0;
  if (cov >= 0.35 && z >= 10) return true;
  const bodyLocked =
    getComputedStyle(document.body).overflow === "hidden" ||
    getComputedStyle(document.documentElement).overflow === "hidden";
  return bodyLocked && cov >= 0.2;
}

/** Zones likely obscured by a blocking overlay (everything else with lower/equal stack). */
export function obscuredZoneIds(
  blockingZoneId: string,
  zones: Array<{ zoneId: string; liveRef?: string; blocking?: boolean }>,
): string[] {
  return zones.filter((z) => z.zoneId !== blockingZoneId && !z.blocking).map((z) => z.zoneId);
}
