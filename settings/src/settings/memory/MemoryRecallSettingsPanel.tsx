import { Select } from "@pm/shared/components/Select";
import { Input } from "@/components/ui/input";

export type MemoryRecallSettings = {
  recall_profile: "off" | "lexical" | "hybrid" | "shadow";
  richness: "concise" | "balanced" | "rich";
  dense_budget_ms: number;
};

type Props = {
  settings: MemoryRecallSettings;
  onChange: (next: MemoryRecallSettings) => void;
};

const PROFILE_OPTIONS = [
  { value: "hybrid", label: "Hybrid (default) — BM25 + dense + inject" },
  { value: "lexical", label: "Lexical — BM25 only + inject" },
  { value: "shadow", label: "Shadow — score and log, no inject" },
  { value: "off", label: "Off — no recall" },
] as const;

const RICHNESS_OPTIONS = [
  { value: "concise", label: "Concise — top 3, ~800 chars" },
  { value: "balanced", label: "Balanced — top 5, ~1500 chars" },
  { value: "rich", label: "Rich — top 8, ~2500 chars" },
] as const;

const hintClassName = "m-0 text-[11px] leading-4 text-zinc-500 dark:text-zinc-400";
const fieldStackClassName = "mt-3 grid gap-1.5";

export function MemoryRecallSettingsPanel({ settings, onChange }: Props) {
  return (
    <section className="mt-2 mb-2 rounded-[10px] border border-border bg-pane px-2.5 pb-2.5 pt-2">
      <h2 className="mb-2 mt-0 text-[0.92rem] font-semibold">
        Memory recall
      </h2>
      <p className={hintClassName} style={{ marginBottom: 4 }}>
        Query-conditioned snippets from past chats. Profiles control cost; richness
        controls how much is injected into the next turn.
      </p>

      <div className="pm-row">
        <label>Profile</label>
        <Select
          value={settings.recall_profile}
          onChange={(value) =>
            onChange({
              ...settings,
              recall_profile: value as MemoryRecallSettings["recall_profile"],
            })
          }
          options={[...PROFILE_OPTIONS]}
        />
      </div>

      <div className="pm-row">
        <label>Richness</label>
        <Select
          value={settings.richness}
          onChange={(value) =>
            onChange({
              ...settings,
              richness: value as MemoryRecallSettings["richness"],
            })
          }
          options={[...RICHNESS_OPTIONS]}
        />
      </div>

      <div className={fieldStackClassName}>
        <div className="pm-row" style={{ marginTop: 0 }}>
          <label htmlFor="recall-dense-budget">Dense latency budget (ms)</label>
          <Input
            id="recall-dense-budget"
            type="number"
            min={0}
            step={10}
            className="h-9 max-w-[160px]"
            value={settings.dense_budget_ms}
            onChange={(e) =>
              onChange({
                ...settings,
                dense_budget_ms: Math.max(0, Number(e.target.value) || 0),
              })
            }
          />
        </div>
        <p className={hintClassName}>
          When dense search exceeds this budget, the next turn falls back to lexical-only.
          Set 0 to disable the budget check.
        </p>
      </div>
    </section>
  );
}
