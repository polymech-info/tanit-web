import { useState } from "react";

import type { WizardPresetId } from "./types";

export function WizardMark({ kind }: { kind: WizardPresetId }) {
  const [failed, setFailed] = useState(false);
  const src = kind === "codex" ? "/chatgpt.svg" : `/${kind}.svg`;
  const letter = kind === "openrouter" ? "OR" : kind.slice(0, 1).toUpperCase();
  if (failed) {
    return <span className="pm-wizard-mark pm-wizard-mark-fallback">{letter}</span>;
  }
  return <img className="pm-wizard-mark" src={src} alt="" onError={() => setFailed(true)} />;
}
