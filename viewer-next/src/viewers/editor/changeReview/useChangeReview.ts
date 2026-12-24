import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isCommandLlmEnabled } from "@/bridge/appFeatures";
import type { ChangesGetResult, PendingChangeSummary } from "@/bridge/hostBridge";
import {
  onHostMessage,
  parseChangesUpdated,
  requestPendingChange,
  resolvePendingChange,
} from "@/bridge/hostBridge";
import { computeReviewHunks, type ReviewHunk } from "./reviewHunks";

export type ChangeReviewHint = {
  id?: string;
  plus?: number;
  minus?: number;
  pending_count?: number;
};

export type ChangeReviewController = {
  reviewOn: boolean;
  reviewBusy: boolean;
  reviewErr: string | null;
  reviewBefore: string | null;
  reviewAfter: string | null;
  reviewChange: PendingChangeSummary | null;
  reviewChanges: PendingChangeSummary[];
  pendingCount: number;
  hasPendingHint: boolean;
  hunks: ReviewHunk[];
  hunkIndex: number;
  toggleReview: () => void;
  goChange: (delta: number) => void;
  goToHunk: (index: number) => void;
  resolveReview: (action: "accept" | "reject", scope?: "one" | "file") => Promise<void>;
  reset: () => void;
};

export function useChangeReview(opts: {
  path: string;
  fileKey: string;
  pendingHint?: ChangeReviewHint;
  applyBuffer: (text: string) => void;
  onEnterReview?: () => void;
}): ChangeReviewController {
  const { path, fileKey, pendingHint, applyBuffer, onEnterReview } = opts;
  const enabled = isCommandLlmEnabled();
  const [reviewOn, setReviewOn] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewErr, setReviewErr] = useState<string | null>(null);
  const [reviewBefore, setReviewBefore] = useState<string | null>(null);
  const [reviewAfter, setReviewAfter] = useState<string | null>(null);
  const [reviewChange, setReviewChange] = useState<PendingChangeSummary | null>(null);
  const [reviewChanges, setReviewChanges] = useState<PendingChangeSummary[]>([]);
  const [livePendingCount, setLivePendingCount] = useState(0);
  const [ignoreStaleHint, setIgnoreStaleHint] = useState(false);
  const [hunkIndex, setHunkIndex] = useState(0);
  const dismissedRef = useRef(false);
  const autoIdRef = useRef("");
  const hintId = typeof pendingHint?.id === "string" ? pendingHint.id : "";

  const hunks = useMemo(
    () => computeReviewHunks(reviewBefore, reviewAfter, reviewChange?.hunks),
    [reviewAfter, reviewBefore, reviewChange?.hunks],
  );

  useEffect(() => {
    setHunkIndex(0);
  }, [reviewChange?.id, hunks.length]);

  const pendingCount = enabled
    ? ignoreStaleHint
      ? livePendingCount
      : livePendingCount || pendingHint?.pending_count || (hintId ? 1 : 0)
    : 0;
  const hasPendingHint = enabled && !ignoreStaleHint && (
    pendingCount > 0 || hintId.length > 0
  );

  const applyPayload = useCallback((result: ChangesGetResult) => {
    setLivePendingCount(result.pending_count ?? result.changes?.length ?? (result.change ? 1 : 0));
    setReviewChanges(result.changes ?? (result.change ? [result.change] : []));
    if (!result.ok) {
      setReviewErr(result.error || "Could not load change");
      return;
    }
    if (result.empty || !result.change) {
      setReviewBefore(null);
      setReviewAfter(null);
      setReviewChange(null);
      return;
    }
    setReviewChange(result.change);
    if (result.text_skipped) {
      setReviewErr("Change is too large to preview");
      setReviewBefore(null);
      setReviewAfter(null);
      return;
    }
    setReviewErr(null);
    setReviewBefore(result.before_text ?? "");
    setReviewAfter(result.after_text ?? "");
    if (typeof result.after_text === "string")
      applyBuffer(result.after_text);
  }, [applyBuffer]);

  const reset = useCallback(() => {
    setReviewOn(false);
    setReviewBusy(false);
    setReviewErr(null);
    setReviewBefore(null);
    setReviewAfter(null);
    setReviewChange(null);
    setReviewChanges([]);
    setLivePendingCount(0);
  }, []);

  useEffect(() => {
    dismissedRef.current = false;
    autoIdRef.current = "";
    setIgnoreStaleHint(false);
    reset();
  }, [fileKey, reset]);

  useEffect(() => {
    setIgnoreStaleHint(false);
  }, [hintId]);

  const load = useCallback(async (changeId?: string) => {
    if (!enabled) return;
    if (!path) {
      setReviewErr("No file path");
      return;
    }
    setReviewBusy(true);
    setReviewErr(null);
    try {
      applyPayload(await requestPendingChange(path, { change_id: changeId }));
    } finally {
      setReviewBusy(false);
    }
  }, [applyPayload, enabled, path]);

  const toggleReview = useCallback(() => {
    if (!enabled) return;
    if (reviewOn) {
      dismissedRef.current = true;
      reset();
      return;
    }
    dismissedRef.current = false;
    onEnterReview?.();
    setReviewOn(true);
    void load();
  }, [enabled, load, onEnterReview, reset, reviewOn]);

  const goToHunk = useCallback((index: number) => {
    if (!hunks.length) return;
    setHunkIndex(Math.max(0, Math.min(index, hunks.length - 1)));
  }, [hunks.length]);

  const goChange = useCallback((delta: number) => {
    const n = hunks.length;
    if (n > 0) {
      const next = hunkIndex + delta;
      if (next >= 0 && next < n) {
        setHunkIndex(next);
        return;
      }
    }
    if (reviewChanges.length > 1 && reviewChange) {
      const idx = reviewChanges.findIndex((c) => c.id === reviewChange.id);
      if (idx >= 0) {
        const ni = (idx + (delta > 0 ? 1 : -1) + reviewChanges.length) % reviewChanges.length;
        void load(reviewChanges[ni].id);
        return;
      }
    }
    if (n > 0)
      setHunkIndex((hunkIndex + delta + n) % n);
  }, [hunkIndex, hunks.length, load, reviewChange, reviewChanges]);

  const resolveReview = useCallback(
    async (action: "accept" | "reject", scope: "one" | "file" = "one") => {
      if (!enabled) return;
      if (scope === "one" && !reviewChange) return;
      setReviewBusy(true);
      setReviewErr(null);
      try {
        const result = await resolvePendingChange({
          session_id: reviewChange?.session_id,
          change_id: reviewChange?.id,
          path,
          action,
          scope,
        });
        if (!result.ok) {
          setReviewErr(result.error || `Could not ${action}`);
          return;
        }
        if (typeof result.applied_text === "string")
          applyBuffer(result.applied_text);
        const remaining = result.remaining_pending ?? 0;
        setLivePendingCount(remaining);
        if (remaining > 0 && scope === "one") {
          await load();
          return;
        }
        dismissedRef.current = true;
        autoIdRef.current = reviewChange?.id || hintId || autoIdRef.current;
        setIgnoreStaleHint(true);
        reset();
      } finally {
        setReviewBusy(false);
      }
    },
    [applyBuffer, enabled, load, path, pendingHint?.id, reset, reviewChange],
  );

  useEffect(() => {
    if (!enabled) return;
    return onHostMessage((data) => {
      const updated = parseChangesUpdated(data);
      if (!updated) return;
      const eventPath = (updated.path ?? "").replace(/\\/g, "/");
      const openPath = path.replace(/\\/g, "/");
      if (eventPath && openPath && eventPath.toLowerCase() !== openPath.toLowerCase())
        return;
      applyPayload(updated);
      if (updated.change) {
        dismissedRef.current = false;
        autoIdRef.current = updated.change.id;
        setIgnoreStaleHint(false);
        onEnterReview?.();
        setReviewOn(true);
      } else if (!updated.pending_count) {
        setIgnoreStaleHint(true);
        reset();
      }
    });
  }, [applyPayload, enabled, onEnterReview, path, reset]);

  useEffect(() => {
    if (!enabled) return;
    const id = pendingHint?.id || "";
    if (!path || !hasPendingHint || reviewOn || reviewBusy) return;
    if (dismissedRef.current && autoIdRef.current === id) return;
    dismissedRef.current = false;
    autoIdRef.current = id;
    onEnterReview?.();
    setReviewOn(true);
    void load();
  }, [enabled, hasPendingHint, load, onEnterReview, path, pendingHint?.id, reviewBusy, reviewOn]);

  return {
    reviewOn,
    reviewBusy,
    reviewErr,
    reviewBefore,
    reviewAfter,
    reviewChange,
    reviewChanges,
    pendingCount,
    hasPendingHint,
    hunks,
    hunkIndex,
    toggleReview,
    goChange,
    goToHunk,
    resolveReview,
    reset,
  };
}
