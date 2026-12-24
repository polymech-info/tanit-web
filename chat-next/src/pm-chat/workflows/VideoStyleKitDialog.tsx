import { useMemo } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Plus, X } from "lucide-react";

import { t } from "../i18n.js";
import { useMediaSrc } from "../mediaSrc";
import { usePmChatStore } from "../pmChatStore";
import { pathFileName } from "../selectionPathIcons";
import { createEmptyStyleKit } from "./styleKits";

function StyleKitRefThumb({ path }: { path: string }) {
  const src = useMediaSrc(path);
  if (!src) return <span className="pm-workflow-kit-ref-glyph" aria-hidden />;
  return <img src={src} alt={pathFileName(path)} draggable={false} />;
}

export function VideoStyleKitDialog() {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const open = usePmChatStore((s) => s.videoStyleKitOpen);
  const setOpen = usePmChatStore((s) => s.setVideoStyleKitOpen);
  const kits = usePmChatStore((s) => s.videoStyleKits);
  const activeId = usePmChatStore((s) => s.activeVideoStyleKitId);
  const setKits = usePmChatStore((s) => s.setVideoStyleKits);
  const setActive = usePmChatStore((s) => s.setActiveVideoStyleKitId);
  const applyKit = usePmChatStore((s) => s.applyVideoStyleKit);
  const openAdd = usePmChatStore((s) => s.setFilmstripAddOpen);

  const kit = useMemo(
    () => kits.find((k) => k.id === activeId) ?? kits[0] ?? null,
    [kits, activeId],
  );

  const patchActive = (partial: { name?: string; guidelines?: string; refs?: string[] }) => {
    if (!kit) return;
    setKits(kits.map((k) => (k.id === kit.id ? { ...k, ...partial } : k)));
  };

  const addKit = () => {
    const next = createEmptyStyleKit(kits.length + 1);
    setKits([...kits, next]);
    setActive(next.id);
  };

  const deleteKit = (id: string) => {
    const next = kits.filter((k) => k.id !== id);
    setKits(next);
    if (activeId === id) setActive(next[0]?.id ?? "");
  };

  return (
    <DialogPrimitive.Root
      open={open}
      modal={false}
      onOpenChange={(next) => {
        if (!next) {
          const s = usePmChatStore.getState();
          if (s.filmstripAddOpen || s.pendingVideoWellAssign === "refs") return;
        }
        setOpen(next);
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="pm-workflow-kit-overlay" />
        <DialogPrimitive.Content
          className="pm-workflow-kit-dialog"
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          onFocusOutside={(e) => e.preventDefault()}
        >
          <div className="pm-workflow-kit-head">
            <div className="pm-filmstrip-add-head-row">
              <DialogPrimitive.Title className="pm-filmstrip-add-title">{t("videoStylesTitle")}</DialogPrimitive.Title>
              <DialogPrimitive.Close className="pm-filmstrip-add-close" aria-label={t("qaClose")}>
                <X className="h-3.5 w-3.5" />
              </DialogPrimitive.Close>
            </div>
            <DialogPrimitive.Description className="pm-filmstrip-add-hint">{t("videoStylesHint")}</DialogPrimitive.Description>
          </div>
          <div className="pm-workflow-kit-body">
            <aside className="pm-workflow-kit-list">
              <button type="button" className="pm-workflow-kit-new" onClick={addKit}>
                <Plus size={14} strokeWidth={2} />
                {t("videoStylesNew")}
              </button>
              {kits.length === 0 ? (
                <p className="pm-workflow-kit-empty">{t("videoStylesEmpty")}</p>
              ) : (
                kits.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    className={`pm-workflow-kit-item${k.id === kit?.id ? " is-on" : ""}`}
                    onClick={() => setActive(k.id)}
                  >
                    <span className="pm-workflow-kit-item-name">{k.name}</span>
                    <span className="pm-workflow-kit-item-meta">
                      {k.refs.length} · {k.guidelines.trim() ? "…" : t("videoStylesEmptyMeta")}
                    </span>
                  </button>
                ))
              )}
            </aside>
            <div className="pm-workflow-kit-main">
              {kit ? (
                <>
                  <label className="pm-workflow-kit-field">
                    <span>{t("videoStylesName")}</span>
                    <input
                      value={kit.name}
                      onChange={(e) => patchActive({ name: e.target.value })}
                    />
                  </label>
                  <label className="pm-workflow-kit-field">
                    <span>{t("videoStylesGuidelines")}</span>
                    <textarea
                      rows={4}
                      value={kit.guidelines}
                      placeholder={t("videoStylesGuidelinesPh")}
                      onChange={(e) => patchActive({ guidelines: e.target.value })}
                    />
                  </label>
                  <div className="pm-workflow-kit-refs">
                    <div className="pm-workflow-kit-refs-head">
                      <span>{t("videoStylesRefs")}</span>
                      <button
                        type="button"
                        className="pm-video-styles-btn"
                        onClick={() => openAdd(true, "refs")}
                      >
                        {t("videoStylesAddRef")}
                      </button>
                    </div>
                    <ul className="pm-workflow-kit-ref-thumbs">
                      {kit.refs.map((p) => (
                        <li key={p}>
                          <StyleKitRefThumb path={p} />
                          <button
                            type="button"
                            className="pm-video-well-clear"
                            title={t("selectionStripRemoveTip")}
                            onClick={() => patchActive({ refs: kit.refs.filter((x) => x !== p) })}
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                              <path d="M18 6L6 18M6 6l12 12" />
                            </svg>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="pm-workflow-kit-actions">
                    <button type="button" className="pm-workflow-kit-use" onClick={() => applyKit(kit.id)}>
                      {activeId === kit.id ? t("videoStylesClear") : t("videoStylesUse")}
                    </button>
                    <button type="button" className="pm-workflow-kit-delete" onClick={() => deleteKit(kit.id)}>
                      {t("videoStylesDelete")}
                    </button>
                  </div>
                </>
              ) : (
                <p className="pm-workflow-kit-empty">{t("videoStylesEmpty")}</p>
              )}
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
