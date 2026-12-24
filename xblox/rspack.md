# XBlox Rspack notes

## Bundle visualizer (Rsdoctor)

```bash
cd apps/xblox
npm run analyze:embed   # prod embed + Rsdoctor UI (opens browser)
npm run analyze         # browser prod build + Rsdoctor
```

UI: Bundle Size → Treemap / duplicate packages.

Report server stays up after the build (e.g. `http://127.0.0.1:6015/index.html`).

## Size strategy (keep Monaco)

Embed ≈ **9 MB** on disk (`dist/bundles/xblox/`) after the Monaco slim path — down from ~37–40 MB.

| Approach | What we did |
|---|---|
| **Slim Monaco for VariableBuilder** | `monacoSetupEdcore.ts` loads `edcore.main` + **only** `editor.worker`. No TS/JSON/CSS/HTML language services, no `ts.worker` (~6.6 MB × 2 gone). |
| **Truly async chunks** | Dropped embed `inlineDynamicImports` and `webpackMode: "eager"`. Entry still inlined into `xblox.html`; Monaco / Mermaid / wiring / help / logs load on demand from the same `xblox.pmbundle`. |
| **splitChunks cacheGroups** | `monaco-vendor` + `mermaid-vendor` so Mermaid parser / cytoscape are not copied across ~15 chunks. |

Cold start pays for `xblox.html` (~0.8 MB inlined entry). Opening Variable Builder fetches Monaco edcore (~3.8 MB async). Mermaid preview / help fetches Mermaid async.

Viewer-next **slice** bundles (`viewer-text.pmbundle`) stay separate WebViews — not shared into xblox. Same-origin async chunks inside `xblox.pmbundle` is the right contract (`CBlockView` + `web_bundle_host`).

### Named async chunks

- `xblox.monaco.js` — VariableBuilder pane
- `xblox.monaco-vendor.js` — edcore + editor.worker graph
- `xblox.mermaid.js` / `xblox.mermaid-vendor.js` — MarkdownRenderer + Mermaid
- `xblox.wiring.js`, `xblox.help.js`, `xblox.logs.js`, …

### Key files

- `apps/viewer-next/src/viewers/editor/monacoSetupEdcore.ts` — slim setup
- `apps/shared/customCommands/VariableBuilderMonacoPane.tsx` — uses edcore (not full `MonacoTextEditor` / `monacoSetup.ts`)
- Full viewer editor still uses `monacoSetup.ts` (all language workers) — unchanged
