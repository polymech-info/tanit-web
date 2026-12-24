import { collectionKeysSig, extractCollectionItems } from "./collections";
import { buildDurableLocator, reGround } from "./durable";
import { computeFingerprints, fingerprintDelta, locationBucket } from "./fingerprints";
import {
  classifyKind,
  computeBlocking,
  dismissCandidates,
  isOverlayCandidate,
  obscuredZoneIds,
  purposeFor,
} from "./overlayClassify";
import type {
  DurableLocator,
  PageModelEvent,
  PageModelZone,
  PageModelZoneKind,
  ZoneFingerprints,
} from "./types";

const MAX_ZONES = 16;

export interface InternalZone {
  zoneId: string;
  root: Element;
  kind: PageModelZoneKind;
  purpose: ReturnType<typeof purposeFor>;
  name: string;
  semanticKey: string;
  headingPath: string;
  locationBucket: ReturnType<typeof locationBucket>;
  fingerprints: ZoneFingerprints;
  durable: DurableLocator;
  blocking: boolean;
  collectionKeys: string;
  seq: number;
}

function slug(raw: string): string {
  const s = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return s || "zone";
}

function headingPath(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  let depth = 0;
  while (cur && depth < 6) {
    const h = cur.querySelector(":scope > h1, :scope > h2, :scope > h3, :scope > h4");
    const label = cur.getAttribute("aria-label") || h?.textContent?.trim() || "";
    if (label) parts.unshift(label.replace(/\s+/g, " ").slice(0, 40));
    cur = cur.parentElement;
    depth += 1;
  }
  return parts.slice(-3).join(" / ");
}

function roleHistogramTop(el: Element): string {
  const counts = new Map<string, number>();
  for (const n of Array.from(el.querySelectorAll("button, a, input, select, [role]")).slice(0, 40)) {
    const role = n.getAttribute("role") || n.tagName.toLowerCase();
    counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([r, c]) => `${r}:${c}`)
    .join(",");
}

export function semanticKeyFor(el: Element, kind: PageModelZoneKind, name: string): string {
  const purpose = purposeFor(el, kind);
  const loc = locationBucket(el);
  const roles = roleHistogramTop(el);
  return [kind, purpose, slug(name), loc, roles].join("|");
}

function buildDoc(z: {
  name: string;
  kind: string;
  purpose: string;
  headingPath: string;
  locationBucket: string;
}): string {
  return [z.name, z.kind, z.purpose, z.headingPath, z.locationBucket, "zone"].join(" ");
}

function candidateRoots(): Element[] {
  const out: Element[] = [];
  const seen = new Set<Element>();
  const push = (el: Element | null) => {
    if (!el || !el.isConnected || seen.has(el)) return;
    if (el.hasAttribute("hidden")) return;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return;
    seen.add(el);
    out.push(el);
  };

  for (const dlg of Array.from(document.querySelectorAll("dialog"))) {
    if (dlg instanceof HTMLDialogElement && dlg.open) push(dlg);
  }
  for (const el of Array.from(
    document.querySelectorAll('[role="dialog"], [aria-modal="true"], [data-page-model="overlay"]'),
  )) {
    if (el instanceof Element) push(el);
  }
  for (const el of Array.from(
    document.querySelectorAll(
      "[data-testid], section[aria-label], [role='region'][aria-label], main, form, table, [role='list'], [role='grid']",
    ),
  )) {
    if (el instanceof Element) push(el);
  }
  // Fixed overlays not caught above
  for (const el of Array.from(document.body?.querySelectorAll("*") ?? [])) {
    if (!(el instanceof Element) || seen.has(el)) continue;
    if (!isOverlayCandidate(el)) continue;
    push(el);
  }
  return out.slice(0, 40);
}

export class ZoneGraph {
  private zones = new Map<string, InternalZone>();
  private zoneByRoot = new WeakMap<Element, string>();
  private durableBySemantic = new Map<string, DurableLocator>();
  private nextSeq = 1;
  private dirtyZoneIds = new Set<string>();
  private pageStructureDirty = false;
  private pendingEvents: PageModelEvent[] = [];
  private lastAdded: string[] = [];
  private lastRemoved: string[] = [];
  private lastChanged: string[] = [];
  private lastObscured = new Set<string>(); // `${zoneId}>${by}`

  owningZoneId(node: Node | null): string | null {
    let cur: Node | null = node;
    while (cur) {
      if (cur instanceof Element) {
        const id = this.zoneByRoot.get(cur);
        if (id) return id;
      }
      cur = cur.parentNode;
    }
    return null;
  }

  markDirtyFromTargets(targets: Node[]): void {
    let anyOwned = false;
    for (const t of targets) {
      const id = this.owningZoneId(t);
      if (id) {
        this.dirtyZoneIds.add(id);
        anyOwned = true;
      }
    }
    if (!anyOwned) this.pageStructureDirty = true;
  }

  markPageStructureDirty(): void {
    this.pageStructureDirty = true;
  }

  onEpochReset(): void {
    // Keep durable locators across epoch for V3 re-ground; drop live graph.
    for (const z of this.zones.values()) {
      this.durableBySemantic.set(z.semanticKey, z.durable);
    }
    this.zones.clear();
    this.zoneByRoot = new WeakMap();
    this.dirtyZoneIds.clear();
    this.pageStructureDirty = true;
    this.pendingEvents = [];
    this.lastAdded = [];
    this.lastRemoved = [];
    this.lastChanged = [];
    this.lastObscured = new Set();
  }

  private pushEvent(ev: PageModelEvent): void {
    this.pendingEvents.push(ev);
    if (this.pendingEvents.length > 48) {
      this.pendingEvents = this.pendingEvents.slice(-48);
    }
  }

  /** Full reconcile: discover, match semantic, fingerprint dirty zones. */
  reconcile(revision: number, refFor: (el: Element) => string): void {
    const nextIds = new Set<string>();
    const added: string[] = [];
    const removed: string[] = [];
    const changed: string[] = [];

    // V3: try re-ground durable locators first (reload / epoch).
    if (this.zones.size === 0 && this.durableBySemantic.size) {
      for (const [sem, loc] of this.durableBySemantic) {
        const el = reGround(loc);
        if (!el) continue;
        const kind = classifyKind(el);
        const name =
          el.getAttribute("aria-label") ||
          el.getAttribute("data-testid") ||
          el.id ||
          kind;
        const zoneId = `z-${slug(name)}-${this.nextSeq++}`;
        const fp = computeFingerprints(el);
        const iz: InternalZone = {
          zoneId,
          root: el,
          kind,
          purpose: purposeFor(el, kind),
          name,
          semanticKey: sem,
          headingPath: headingPath(el),
          locationBucket: locationBucket(el),
          fingerprints: fp,
          durable: buildDurableLocator(el),
          blocking: computeBlocking(el),
          collectionKeys: collectionKeysSig(extractCollectionItems(el, refFor)),
          seq: this.nextSeq,
        };
        this.zones.set(zoneId, iz);
        this.zoneByRoot.set(el, zoneId);
        this.pushEvent({ type: "zone-rerendered", zoneId, revision, contentChanged: false });
        changed.push(zoneId);
      }
    }

    const prev = new Map(this.zones);
    const roots = candidateRoots();
    const usedPrev = new Set<string>();

    for (const el of roots) {
      const kind = classifyKind(el);
      const name =
        el.getAttribute("aria-label") ||
        el.getAttribute("data-testid") ||
        el.id ||
        kind;
      const sem = semanticKeyFor(el, kind, name);
      let matched: InternalZone | undefined;

      // Prefer same root
      const existingId = this.zoneByRoot.get(el);
      if (existingId && prev.has(existingId)) {
        matched = prev.get(existingId);
      }
      if (!matched) {
        for (const z of prev.values()) {
          if (usedPrev.has(z.zoneId)) continue;
          if (z.semanticKey === sem) {
            matched = z;
            break;
          }
        }
      }

      if (matched) {
        usedPrev.add(matched.zoneId);
        nextIds.add(matched.zoneId);
        const wasRoot = matched.root;
        const fp = computeFingerprints(el);
        const delta = fingerprintDelta(matched.fingerprints, fp);
        const loc = locationBucket(el);
        const moved = loc !== matched.locationBucket;
        const collectionItems = extractCollectionItems(el, refFor);
        const colSig = collectionKeysSig(collectionItems);
        const colChanged = colSig !== matched.collectionKeys;

        if (wasRoot !== el) {
          this.zoneByRoot.delete(wasRoot);
          this.pushEvent({
            type: "zone-rerendered",
            zoneId: matched.zoneId,
            revision,
            contentChanged: delta.content || delta.actions,
          });
        }

        matched.root = el;
        matched.kind = kind;
        matched.purpose = purposeFor(el, kind);
        matched.name = name;
        matched.semanticKey = sem;
        matched.headingPath = headingPath(el);
        matched.locationBucket = loc;
        matched.fingerprints = fp;
        matched.durable = buildDurableLocator(el);
        matched.blocking = computeBlocking(el);
        matched.collectionKeys = colSig;
        this.zoneByRoot.set(el, matched.zoneId);
        this.zones.set(matched.zoneId, matched);
        this.durableBySemantic.set(sem, matched.durable);

        const force = this.dirtyZoneIds.has(matched.zoneId) || this.pageStructureDirty;
        if (force || delta.any || moved || colChanged) {
          changed.push(matched.zoneId);
          if (delta.content) this.pushEvent({ type: "content-updated", zoneId: matched.zoneId, revision });
          if (delta.actions && !delta.content) {
            this.pushEvent({ type: "actions-updated", zoneId: matched.zoneId, revision });
          }
          if (moved) this.pushEvent({ type: "zone-moved", zoneId: matched.zoneId, revision });
          if (colChanged) {
            this.pushEvent({
              type: "collection-items-changed",
              zoneId: matched.zoneId,
              revision,
              itemCount: collectionItems?.length,
            });
          }
        }
        continue;
      }

      // New zone
      const zoneId = `z-${slug(name)}-${this.nextSeq++}`;
      const fp = computeFingerprints(el);
      const iz: InternalZone = {
        zoneId,
        root: el,
        kind,
        purpose: purposeFor(el, kind),
        name,
        semanticKey: sem,
        headingPath: headingPath(el),
        locationBucket: locationBucket(el),
        fingerprints: fp,
        durable: buildDurableLocator(el),
        blocking: computeBlocking(el),
        collectionKeys: collectionKeysSig(extractCollectionItems(el, refFor)),
        seq: this.nextSeq,
      };
      this.zones.set(zoneId, iz);
      this.zoneByRoot.set(el, zoneId);
      this.durableBySemantic.set(sem, iz.durable);
      nextIds.add(zoneId);
      added.push(zoneId);
      this.pushEvent({ type: "zone-added", zoneId, revision });
      if (iz.kind === "dialog" && iz.blocking) {
        this.pushEvent({
          type: "modal-opened",
          zoneId,
          purpose: iz.purpose,
          blocking: true,
          revision,
        });
      }
    }

    for (const [id, z] of prev) {
      if (nextIds.has(id)) continue;
      this.zones.delete(id);
      removed.push(id);
      this.pushEvent({ type: "zone-removed", zoneId: id, revision });
      if (z.kind === "dialog") {
        this.pushEvent({ type: "modal-closed", zoneId: id, revision });
      }
    }

    // Obscured / revealed vs blocking overlays (edge-triggered)
    const snapshot = Array.from(this.zones.values()).map((z) => ({
      zoneId: z.zoneId,
      blocking: z.blocking,
    }));
    const nextObscured = new Set<string>();
    for (const z of this.zones.values()) {
      if (!z.blocking) continue;
      const obscured = obscuredZoneIds(z.zoneId, snapshot);
      for (const oid of obscured.slice(0, 8)) {
        const key = `${oid}>${z.zoneId}`;
        nextObscured.add(key);
        if (!this.lastObscured.has(key)) {
          this.pushEvent({ type: "zone-obscured", zoneId: oid, by: z.zoneId, revision });
        }
      }
    }
    for (const key of this.lastObscured) {
      if (nextObscured.has(key)) continue;
      const [zoneId, by] = key.split(">");
      this.pushEvent({ type: "zone-revealed", zoneId, by, revision });
    }
    this.lastObscured = nextObscured;

    this.dirtyZoneIds.clear();
    this.pageStructureDirty = false;
    this.lastAdded = added;
    this.lastRemoved = removed;
    this.lastChanged = Array.from(new Set(changed));
  }

  drainEvents(): PageModelEvent[] {
    const ev = this.pendingEvents;
    this.pendingEvents = [];
    return ev;
  }

  drainDiff(): { addedZones: string[]; removedZones: string[]; changedZones: string[] } {
    const out = {
      addedZones: this.lastAdded,
      removedZones: this.lastRemoved,
      changedZones: this.lastChanged,
    };
    this.lastAdded = [];
    this.lastRemoved = [];
    this.lastChanged = [];
    return out;
  }

  toPublicZones(refFor: (el: Element) => string): PageModelZone[] {
    const zones: PageModelZone[] = [];
    for (const z of this.zones.values()) {
      if (!z.root.isConnected) continue;
      const collectionItems = extractCollectionItems(z.root, refFor);
      const pub: PageModelZone = {
        zoneId: z.zoneId,
        kind: z.kind,
        purpose: z.purpose,
        name: z.name,
        liveRef: refFor(z.root),
        doc: buildDoc(z),
        semanticKey: z.semanticKey,
        headingPath: z.headingPath || undefined,
        locationBucket: z.locationBucket,
        blocking: z.blocking || undefined,
        durable: z.durable,
        fingerprints: z.fingerprints,
      };
      if (z.blocking) {
        const blocked = obscuredZoneIds(
          z.zoneId,
          Array.from(this.zones.values()).map((x) => ({
            zoneId: x.zoneId,
            blocking: x.blocking,
          })),
        );
        if (blocked.length) pub.blockedZones = blocked.slice(0, 8);
        const dismiss = dismissCandidates(z.root, refFor);
        if (dismiss.length) pub.dismissCandidates = dismiss;
      } else if (z.kind === "dialog") {
        const dismiss = dismissCandidates(z.root, refFor);
        if (dismiss.length) pub.dismissCandidates = dismiss;
      }
      if (collectionItems) pub.collectionItems = collectionItems;
      zones.push(pub);
      if (zones.length >= MAX_ZONES) break;
    }
    return zones;
  }
}
