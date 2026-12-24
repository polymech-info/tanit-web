/**
 * Persistent page-model trial (V1–V4 client side).
 * Zone graph + dirty fingerprints + overlays + collections + durable re-ground.
 * Host BM25 ranking (V4) fills model.rankedZones in C++.
 */
import type { PageModelEvent, PageModelSlice } from "./types";
import { ZoneGraph } from "./zoneGraph";

const MAX_EVENTS = 32;
const DEBOUNCE_MS = 50;

export interface MutationBatch {
  textChanged: boolean;
  childList: boolean;
  targets: Node[];
}

export interface PageModelHooks {
  onMutations(revision: number, batch: MutationBatch): void;
  onEpochReset(): void;
  statusSlice(args: {
    revision: number;
    refFor: (el: Element) => string;
  }): PageModelSlice;
}

export function createPageModel(): PageModelHooks {
  const graph = new ZoneGraph();
  let events: PageModelEvent[] = [];
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingRevision = 0;
  let needsReconcile = true;

  const pushEvents = (evs: PageModelEvent[]) => {
    if (!evs.length) return;
    events = events.concat(evs);
    if (events.length > MAX_EVENTS) events = events.slice(-MAX_EVENTS);
  };

  const scheduleReconcile = (revision: number) => {
    pendingRevision = revision;
    needsReconcile = true;
    if (debounceTimer != null) return;
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      // Actual reconcile runs on next statusSlice with refFor (needs mirror).
      needsReconcile = true;
    }, DEBOUNCE_MS);
  };

  return {
    onMutations(revision, batch) {
      if (batch.targets.length) graph.markDirtyFromTargets(batch.targets);
      else graph.markPageStructureDirty();
      if (batch.childList) graph.markPageStructureDirty();
      scheduleReconcile(revision);
    },

    onEpochReset() {
      if (debounceTimer != null) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      graph.onEpochReset();
      events = [];
      needsReconcile = true;
      pendingRevision = 0;
    },

    statusSlice({ revision, refFor }) {
      // Always reconcile on observe — cheap relative to LLM rounds; ensures
      // first status after load and post-debounce mutations are current.
      graph.reconcile(revision || pendingRevision, refFor);
      pushEvents(graph.drainEvents());
      needsReconcile = false;
      const diff = graph.drainDiff();
      const zones = graph.toPublicZones(refFor);
      const blocking = zones.some((z) => z.blocking);
      const slice: PageModelSlice = {
        v: 1,
        feature: "FEATURE_BROWSER_PAGE_MODEL",
        revision,
        zones,
        events: events.slice(-16),
        addedZones: diff.addedZones,
        changedZones: diff.changedZones,
        removedZones: diff.removedZones,
      };
      if (blocking) slice.interactionImpact = "blocks-main-content";
      return slice;
    },
  };
}
