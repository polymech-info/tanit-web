import { Select } from "@pm/shared/components/Select";
import { useT } from "@/i18n/I18nContext";

import type { WizardDraft } from "./types";

const LANGUAGE_OPTIONS = [
  { value: "en", label: "English" },
  { value: "es", label: "Español" },
  { value: "de", label: "Deutsch" },
  { value: "it", label: "Italiano" },
  { value: "fr", label: "Français" },
  { value: "ar", label: "العربية" },
  { value: "zh", label: "中文" },
];

export function WizardGeneralPage({
  draft,
  onDraft,
}: {
  draft: WizardDraft;
  onDraft: (draft: WizardDraft) => void;
}) {
  const tr = useT();
  return (
    <section className="pm-provider-card pm-wizard-card">
      <h2>{tr.tabGeneral}</h2>
      <p className="pm-wizard-lead">{tr.wizardGeneralHelp}</p>
      <div className="pm-row">
        <label>{tr.lblDisplayLanguage}</label>
        <Select
          value={draft.display_language}
          onChange={(value) => onDraft({ ...draft, display_language: value })}
          options={LANGUAGE_OPTIONS}
        />
      </div>
      <div className="pm-row">
        <label>{tr.lblFontSize}</label>
        <Select
          value={String(draft.font_size_extra_pt)}
          onChange={(value) => onDraft({ ...draft, font_size_extra_pt: Number(value) })}
          options={[
            { value: "0", label: tr.optFont0 },
            { value: "1", label: tr.optFont1 },
            { value: "2", label: tr.optFont2 },
            { value: "3", label: tr.optFont3 },
            { value: "4", label: tr.optFont4 },
          ]}
        />
      </div>
    </section>
  );
}
