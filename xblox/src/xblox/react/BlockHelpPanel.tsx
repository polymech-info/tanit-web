import { Suspense, lazy, useEffect, useState } from "react";
import { useT } from "@pm/shared/i18n/I18nContext";
import type { BlockManifestParam, ExecFlags, BlockParamFlag } from "@pm/shared/xblox/manifest";
import { formatManifestValue } from "@pm/shared/xblox/paramHelpText";
import { xbloxGateway } from "@/xblox/rpc/gateway";
import { getCachedBlockHelp, readBlockHelpCached } from "@/xblox/react/blockHelpCache";

const MarkdownRenderer = lazy(() =>
  import(
    /* webpackChunkName: "mermaid" */
    "@pm/viewer/viewers/markdown/MarkdownRenderer"
  ).then((module) => ({ default: module.MarkdownRenderer })),
);

function HelpMarkdown({ content }: { content: string }) {
  return (
    <Suspense fallback={null}>
      <MarkdownRenderer content={content} math={false} />
    </Suspense>
  );
}

function capitalize(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
}

function groupsInOrder(params: BlockManifestParam[]): string[] {
  const seen = new Set<string>();
  const order: string[] = [];
  for (const p of params) {
    const g = p.group ?? "options";
    if (!seen.has(g)) { seen.add(g); order.push(g); }
  }
  return order;
}

const GROUP_LABEL: Record<string, string> = {
  input: "Input", output: "Output", options: "Options", advanced: "Advanced",
  key_overlay: "Key Overlay",
  cursor: "Cursor",
  camera_overlay: "Camera Overlay",
  beauty: "Beauty",
  frame: "Frame",
  background: "Background",
  virtual_camera: "Virtual Camera",
  viewport: "Viewport",
  recording: "Recording",
  audio: "Audio",
  idle: "Idle",
  captions: "Captions",
  capture_options: "Capture",
  mode: "Mode",
  output_file: "Output file",
};

// ── sourcing legend ────────────────────────────────────────────────────────────

function ParamSourceNote({ param }: { param: BlockManifestParam }) {
  if (param.uses_previous) {
    return (
      <span className="xblox-help-param__source xblox-help-param__source--prev">
        ← PREVIOUS
      </span>
    );
  }
  if (param.source === "variable" && param.source_ref) {
    return (
      <span className="xblox-help-param__source xblox-help-param__source--var">
        ← <code>{param.source_ref}</code>
      </span>
    );
  }
  if (param.source === "expression" && param.source_ref) {
    return (
      <span className="xblox-help-param__source xblox-help-param__source--expr">
        ← expr <code>{param.source_ref}</code>
      </span>
    );
  }
  return null;
}

// ── enum / flags ───────────────────────────────────────────────────────────────

function EnumValues({ values }: { values: string[] }) {
  return (
    <div className="xblox-help-param__enums">
      {values.map((v) => (
        <code key={v} className="xblox-help-param__enum-val">{v}</code>
      ))}
    </div>
  );
}

function FlagList({ flags }: { flags: BlockParamFlag[] }) {
  return (
    <div className="xblox-help-param__flags">
      {flags.map((f) => (
        <div key={f.value} className="xblox-help-param__flag">
          <span className="xblox-help-param__flag-label">{f.label}</span>
          {f.description && (
            <span className="xblox-help-param__flag-desc"> — {f.description}</span>
          )}
        </div>
      ))}
    </div>
  );
}

// ── param row ──────────────────────────────────────────────────────────────────

function ParamRow({ param: p, currentValue }: { param: BlockManifestParam; currentValue?: unknown }) {
  if (p.hidden) return null;
  const dflt = formatManifestValue(p.default);
  const displayName = p.label ? p.label : capitalize(p.name);
  const resolveTokens = p.resolve ?? [];
  const hasCurrent = currentValue !== undefined;
  const currentStr = hasCurrent ? formatManifestValue(currentValue) : null;
  const currentMatchesDefault = currentStr === dflt;

  return (
    <div className="xblox-help-param">
      <div className="xblox-help-param__header">
        <span className="xblox-help-param__name">{displayName}</span>
        <span className="xblox-help-param__kind">{p.kind}</span>
        {p.required && <span className="xblox-help-param__req">required</span>}
        <ParamSourceNote param={p} />
      </div>

      {p.description && <p className="xblox-help-param__desc">{p.description}</p>}

      {p.enum_values && p.enum_values.length > 0 && (
        <EnumValues values={p.enum_values} />
      )}

      {p.flags && p.flags.length > 0 && (
        <FlagList flags={p.flags} />
      )}

      <div className="xblox-help-param__meta">
        {hasCurrent && currentStr !== null && (
          <span className={`xblox-help-param__current${currentMatchesDefault ? " xblox-help-param__current--dim" : ""}`}>
            <span className="xblox-help-param__default-label">current:</span>
            <code className="xblox-help-param__default-val">{currentStr}</code>
          </span>
        )}
        {dflt !== null && (
          <span className="xblox-help-param__default">
            <span className="xblox-help-param__default-label">default:</span>
            <code className="xblox-help-param__default-val">{dflt}</code>
          </span>
        )}
        {p.min !== undefined && p.max !== undefined && (
          <span className="xblox-help-param__range">range: {p.min}–{p.max}</span>
        )}
        {resolveTokens.includes("variables") && (
          <span className="xblox-help-param__resolve">$&#123;var&#125;</span>
        )}
        {resolveTokens.includes("globs") && (
          <span className="xblox-help-param__resolve">glob</span>
        )}
      </div>
    </div>
  );
}

function ParamGroup({ group, params, currentValues }: { group: string; params: BlockManifestParam[]; currentValues?: Record<string, unknown> }) {
  const visible = params.filter((p) => !p.hidden);
  if (!visible.length) return null;
  return (
    <div className="xblox-help-params__group">
      <div className="xblox-help-params__group-label">
        {GROUP_LABEL[group] ?? capitalize(group)}
      </div>
      {visible.map((p) => <ParamRow key={p.name} param={p} currentValue={currentValues?.[p.name]} />)}
    </div>
  );
}

function ParamMap({ params, currentValues }: { params: BlockManifestParam[]; currentValues?: Record<string, unknown> }) {
  const groups = groupsInOrder(params);
  return (
    <div className="xblox-help-params">
      {groups.map((g) => (
        <ParamGroup key={g} group={g} params={params.filter((p) => (p.group ?? "options") === g)} currentValues={currentValues} />
      ))}
    </div>
  );
}

// ── exec flags / block type legend ────────────────────────────────────────────

type ExecBadge = { label: string; title: string; cls: string };

function blockTypeBadges(ef: ExecFlags): ExecBadge[] {
  const out: ExecBadge[] = [];
  if (ef.iterable)            out.push({ label: "Iterable",    title: "Result array runs children once per element (PREVIOUS = element, index = position)", cls: "iter" });
  if (ef.is_container)        out.push({ label: "Container",   title: "Owns and orchestrates child block lists", cls: "container" });
  if (ef.supports_background) out.push({ label: "Background",  title: "Can run without blocking the chain", cls: "bg" });
  if (ef.supports_cancel)     out.push({ label: "Cancellable", title: "Respects Stop while running", cls: "cancel" });
  if (ef.singleton)           out.push({ label: "Singleton",   title: "At most one instance running at a time", cls: "singleton" });
  if (ef.has_side_effects === false) out.push({ label: "Pure", title: "No filesystem, network or device access — safe under Simulate", cls: "pure" });
  return out;
}

function ExecFlagsLegend({ ef }: { ef: ExecFlags }) {
  const badges = blockTypeBadges(ef);
  const showIterable = ef.iterable;

  if (!badges.length && !showIterable) return null;

  return (
    <div className="xblox-help-exec">
      {badges.length > 0 && (
        <div className="xblox-help-exec__badges">
          {badges.map((b) => (
            <span key={b.label} className={`xblox-help-exec__badge xblox-help-exec__badge--${b.cls}`} title={b.title}>
              {b.label}
            </span>
          ))}
        </div>
      )}
      {showIterable && (
        <div className="xblox-help-exec__vars">
          <div className="xblox-help-exec__vars-label">Built-in variables inside children</div>
          <div className="xblox-help-exec__var">
            <code>PREVIOUS</code>
            <span>Current array element</span>
          </div>
          <div className="xblox-help-exec__var">
            <code>index</code>
            <span>Zero-based element position</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ── adjacent doc .md loader ────────────────────────────────────────────────────

function displayLanguage(): string {
  return (window as Window & { SYSTEM_CONTEXT?: { language?: { displayLanguage?: string } } })
    .SYSTEM_CONTEXT?.language?.displayLanguage ?? "en";
}

const BLOCK_HELP_FETCH_DEBOUNCE_MS = 120;

function useBlockHelpMd(blockKind: string | undefined, initialMd: string | undefined): string | null {
  const [md, setMd] = useState<string | null>(() => {
    if (initialMd) return initialMd;
    if (!blockKind) return null;
    return getCachedBlockHelp(blockKind, displayLanguage()) ?? null;
  });

  useEffect(() => {
    if (initialMd) {
      setMd(initialMd);
      return;
    }
    if (!blockKind) {
      setMd(null);
      return;
    }

    const lang = displayLanguage();
    const cached = getCachedBlockHelp(blockKind, lang);
    if (cached !== undefined) {
      setMd(cached);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void readBlockHelpCached(blockKind, lang).then((text) => {
        if (!cancelled) setMd(text);
      });
    }, BLOCK_HELP_FETCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [blockKind, initialMd]);

  return md;
}

function useAdjacentDocMd(documentPath: string | undefined): string | null {
  const [md, setMd] = useState<string | null>(null);

  useEffect(() => {
    if (!documentPath) {
      console.debug("[xblox/help] no documentPath; skipping adjacent .md lookup");
      setMd(null);
      return;
    }
    const lang = displayLanguage();

    let cancelled = false;
    async function load() {
      const base = documentPath!.replace(/\.[^./\\]+$/, "");
      const langs = Array.from(new Set([lang, "en"]));
      console.debug("[xblox/help] adjacent .md lookup", { documentPath, base, langs });
      for (const l of langs) {
        const path = `${base}.${l}.md`;
        try {
          console.debug("[xblox/help] fsReadText ->", path);
          const result = await xbloxGateway.readText(path);
          console.debug("[xblox/help] fsReadText <-", path, {
            ok: result.ok,
            found: result.data?.found,
            textLen: result.data?.text?.length ?? 0,
            error: result.error,
          });
          if (!cancelled && result.ok && result.data?.found && result.data.text) {
            console.debug("[xblox/help] adjacent .md loaded", path);
            setMd(result.data.text);
            return;
          }
        } catch (err) {
          console.warn("[xblox/help] fsReadText threw for", path, err);
        }
      }
      if (!cancelled) {
        console.debug("[xblox/help] no adjacent .md found for", base);
        setMd(null);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [documentPath]);

  return md;
}

// ── main component ─────────────────────────────────────────────────────────────

type BlockHelpPanelProps = {
  helpMd?: string;
  blockKind?: string;
  description?: string;
  blockLabel?: string;
  nativeParams?: BlockManifestParam[];
  execFlags?: ExecFlags;
  documentPath?: string;
  /** Current field values of the live block node (to show "current: …" alongside defaults). */
  currentValues?: Record<string, unknown>;
};

export function BlockHelpPanel({ helpMd, blockKind, description, blockLabel, nativeParams, execFlags, documentPath, currentValues }: BlockHelpPanelProps) {
  const t = useT();
  const hasParams = nativeParams && nativeParams.length > 0;
  const resolvedHelpMd = useBlockHelpMd(blockKind, helpMd);
  const adjacentMd = useAdjacentDocMd(documentPath);

  const isEmpty = resolvedHelpMd == null && description == null && !hasParams && !execFlags;

  if (isEmpty && !adjacentMd) {
    return (
      <div className="xblox-help-panel xblox-help-panel--empty">
        <span className="xblox-help-panel__hint">{t.xbloxHelpNoBlock}</span>
      </div>
    );
  }

  if (resolvedHelpMd) {
    return (
      <div className="xblox-help-panel xblox-help-panel--md">
        <HelpMarkdown content={resolvedHelpMd} />
        {adjacentMd && (
          <div className="xblox-help-panel__doc-md">
            <HelpMarkdown content={adjacentMd} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="xblox-help-panel xblox-help-panel--desc">
      {blockLabel && <h3 className="xblox-help-panel__heading">{blockLabel}</h3>}
      {execFlags && <ExecFlagsLegend ef={execFlags} />}
      {description
        ? <p className="xblox-help-panel__desc">{description}</p>
        : !hasParams && !adjacentMd
          ? <span className="xblox-help-panel__hint">{t.xbloxHelpNoContent}</span>
          : null}
      {hasParams && <ParamMap params={nativeParams!} currentValues={currentValues} />}
      {adjacentMd && (
        <div className="xblox-help-panel__doc-md">
          <HelpMarkdown content={adjacentMd} />
        </div>
      )}
    </div>
  );
}
