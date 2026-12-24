/** Trial page-model types (FEATURE_BROWSER_PAGE_MODEL). Easy to delete with pageModel/. */

export type PageModelZoneKind =
  | "dialog"
  | "banner"
  | "rail"
  | "region"
  | "form"
  | "collection"
  | "unknown";

export type PageModelPurpose =
  | "promotion"
  | "consent"
  | "authentication"
  | "confirmation"
  | "notification"
  | "support-chat"
  | "navigation"
  | "form"
  | "unknown";

export type PageModelEventType =
  | "zone-added"
  | "zone-removed"
  | "zone-rerendered"
  | "zone-moved"
  | "content-updated"
  | "actions-updated"
  | "state-updated"
  | "modal-opened"
  | "modal-closed"
  | "zone-obscured"
  | "zone-revealed"
  | "collection-items-changed";

export type LocationBucket = "tl" | "tr" | "bl" | "br" | "center" | "full" | "offscreen";

export interface PageModelEvent {
  type: PageModelEventType;
  zoneId?: string;
  purpose?: PageModelPurpose;
  blocking?: boolean;
  by?: string;
  revision?: number;
  contentChanged?: boolean;
  itemCount?: number;
}

export interface DismissCandidate {
  ref: string;
  name: string;
  confidence: number;
}

export interface ZoneFingerprints {
  structure: string;
  text: string;
  actions: string;
  geometry: string;
}

export interface DurableLocator {
  testId?: string;
  ariaLabel?: string;
  role?: string;
  tag?: string;
  id?: string;
  textSig?: string;
  cssHint?: string;
}

export interface CollectionItem {
  key: string;
  liveRef?: string;
  name?: string;
}

export interface PageModelZone {
  zoneId: string;
  kind: PageModelZoneKind;
  purpose: PageModelPurpose;
  name: string;
  liveRef?: string;
  /** BM25 / lexical document for host ranking (V4). */
  doc: string;
  semanticKey: string;
  headingPath?: string;
  locationBucket?: LocationBucket;
  parentZoneId?: string;
  blocking?: boolean;
  blockedZones?: string[];
  dismissCandidates?: DismissCandidate[];
  durable?: DurableLocator;
  collectionItems?: CollectionItem[];
  fingerprints?: ZoneFingerprints;
}

export interface RankedZone {
  zoneId: string;
  score: number;
  liveRef?: string;
  name?: string;
}

export interface PageModelSlice {
  v: 1;
  feature: "FEATURE_BROWSER_PAGE_MODEL";
  revision: number;
  zones: PageModelZone[];
  events: PageModelEvent[];
  addedZones: string[];
  changedZones: string[];
  removedZones: string[];
  interactionImpact?: string;
  /** Host may fill via BM25 (V4); JS leaves empty. */
  rankedZones?: RankedZone[];
}
