import { useState } from "react";

import { useT } from "@pm/shared/i18n/I18nContext";
import type { HgMachineCaps } from "@pm/shared/settings/hgModelCatalog";
import { peekHfModelCard, type HfModelCard } from "@pm/shared/settings/hfHubSearch";
import type { HgVariantState } from "@pm/shared/settings/useHgModelsDownload";

type LocalCardOpts = {
  repoId?: string;
  sidecarDescription?: string;
  filename?: string;
};

type LocalCard = {
  text: string;
  card: HfModelCard | null;
};

export function useHgRepoInspect({
  fetchCard,
  loadLocalCard,
  probeRepo,
  variants,
  selectedRepo,
  machine,
  busy,
  error,
  onDownload,
  onCancel,
}: {
  fetchCard: (repoId: string) => Promise<HfModelCard | null>;
  loadLocalCard?: (opts: LocalCardOpts) => Promise<LocalCard>;
  probeRepo: (repoId: string) => void | Promise<void>;
  variants: HgVariantState[];
  selectedRepo: string;
  machine: HgMachineCaps | null;
  busy: boolean;
  error: string;
  onDownload: (repoId: string, aliasOrRepo: string, variant: string) => void;
  onCancel: (taskId: string) => void;
}) {
  const tr = useT();
  const [inspectedRepo, setInspectedRepo] = useState("");
  const [inspectedText, setInspectedText] = useState("");
  const [inspectedCard, setInspectedCard] = useState<HfModelCard | null>(null);
  const [inspectError, setInspectError] = useState("");
  const [inspecting, setInspecting] = useState(false);
  const [variantsRepo, setVariantsRepo] = useState("");

  function closeInspect() {
    setInspectedRepo("");
    setInspectedText("");
    setInspectedCard(null);
    setInspectError("");
    setInspecting(false);
  }

  async function inspectRepo(repoId: string, preview = "") {
    if (inspectedRepo === repoId) {
      closeInspect();
      return;
    }
    const seed = preview.trim();
    const cached = peekHfModelCard(repoId);
    setInspectedRepo(repoId);
    setInspectedText(seed || cached?.description || "");
    setInspectedCard(cached);
    setInspectError("");
    setInspecting(true);
    try {
      const card = await fetchCard(repoId);
      setInspectedCard(card);
      if (card?.description) setInspectedText(card.description);
      else if (!seed) setInspectError(tr.hgCardEmpty);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setInspectError(seed ? `${tr.hgCardFailed}: ${message}` : message);
    } finally {
      setInspecting(false);
    }
  }

  async function inspectLocal(key: string, opts: LocalCardOpts) {
    if (!loadLocalCard) return;
    if (inspectedRepo === key) {
      closeInspect();
      return;
    }
    const seed = opts.sidecarDescription?.trim() || "";
    const cached = opts.repoId ? peekHfModelCard(opts.repoId) : null;
    setInspectedRepo(key);
    setInspectedText(seed || cached?.description || "");
    setInspectedCard(cached);
    setInspectError("");
    setInspecting(true);
    try {
      const loaded = await loadLocalCard(opts);
      setInspectedText(loaded.text);
      setInspectedCard(loaded.card);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!seed) setInspectError(message || tr.hgCardEmpty);
    } finally {
      setInspecting(false);
    }
  }

  function closeVariants() {
    setVariantsRepo("");
  }

  function toggleVariants(repoId: string) {
    if (variantsRepo === repoId) {
      setVariantsRepo("");
      return;
    }
    setVariantsRepo(repoId);
    void probeRepo(repoId);
  }

  function rowCard(repoId: string, preview = "") {
    const detailsOpen = inspectedRepo === repoId;
    const variantsOpen = variantsRepo === repoId;
    return {
      detailsOpen,
      detailsLoading: inspecting && detailsOpen,
      card: detailsOpen ? inspectedCard : null,
      text: detailsOpen ? inspectedText : "",
      error: detailsOpen ? inspectError : "",
      variantsOpen,
      variantsLoading: busy && variantsOpen && !variants.length,
      variantsError: variantsOpen ? error : "",
      variants: variantsOpen ? variants : [],
      selectedRepo: selectedRepo || repoId,
      machine,
      onDetails: () => void inspectRepo(repoId, preview),
      onVariants: () => toggleVariants(repoId),
      onDownload,
      onCancel,
    };
  }

  return {
    inspectedRepo,
    inspecting,
    inspectedText,
    inspectedCard,
    inspectError,
    variantsRepo,
    inspectRepo,
    inspectLocal,
    closeVariants,
    toggleVariants,
    rowCard,
  };
}
