import type { LocationBucket, ZoneFingerprints } from "./types";

export function locationBucket(el: Element): LocationBucket {
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return "offscreen";
  const vw = Math.max(1, innerWidth);
  const vh = Math.max(1, innerHeight);
  const cov = (r.width * r.height) / (vw * vh);
  if (cov > 0.85) return "full";
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const left = cx < vw / 2;
  const top = cy < vh / 2;
  if (Math.abs(cx - vw / 2) < vw * 0.15 && Math.abs(cy - vh / 2) < vh * 0.15) return "center";
  if (top && left) return "tl";
  if (top && !left) return "tr";
  if (!top && left) return "bl";
  return "br";
}

function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

function actionSig(root: Element): string {
  const parts: string[] = [];
  const nodes = root.querySelectorAll(
    'button, [role="button"], a[href], input, select, textarea, [role="link"]',
  );
  for (const n of Array.from(nodes).slice(0, 24)) {
    const role = n.getAttribute("role") || n.tagName.toLowerCase();
    const name = (
      n.getAttribute("aria-label") ||
      (n instanceof HTMLInputElement ? n.name || n.type : "") ||
      (n instanceof HTMLElement ? n.innerText : "") ||
      ""
    )
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 32)
      .toLowerCase();
    parts.push(`${role}:${name}`);
  }
  return fnv1a(parts.join("|"));
}

function structureSig(root: Element): string {
  const tags = new Map<string, number>();
  let count = 0;
  const walk = root.querySelectorAll("*");
  for (const n of Array.from(walk).slice(0, 200)) {
    const t = n.tagName.toLowerCase();
    tags.set(t, (tags.get(t) ?? 0) + 1);
    count += 1;
  }
  const top = Array.from(tags.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([t, c]) => `${t}:${c}`)
    .join(",");
  return fnv1a(`${count}|${top}`);
}

function textSig(root: Element): string {
  const text = (root.textContent || "").replace(/\s+/g, " ").trim().slice(0, 240).toLowerCase();
  return fnv1a(text);
}

function geometrySig(root: Element): string {
  const r = root.getBoundingClientRect();
  const q = (n: number) => Math.round(n / 8) * 8;
  return `${q(r.left)},${q(r.top)},${q(r.width)},${q(r.height)}`;
}

export function computeFingerprints(root: Element): ZoneFingerprints {
  return {
    structure: structureSig(root),
    text: textSig(root),
    actions: actionSig(root),
    geometry: geometrySig(root),
  };
}

export function fingerprintDelta(
  prev: ZoneFingerprints | undefined,
  next: ZoneFingerprints,
): { content: boolean; actions: boolean; geometry: boolean; any: boolean } {
  if (!prev) return { content: true, actions: true, geometry: true, any: true };
  const content = prev.structure !== next.structure || prev.text !== next.text;
  const actions = prev.actions !== next.actions;
  const geometry = prev.geometry !== next.geometry;
  return { content, actions, geometry, any: content || actions || geometry };
}
