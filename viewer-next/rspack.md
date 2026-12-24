# Rspack migration — viewer-next

Replace the dual Webpack (`build:embed`) + Vite (`dev`) setup with **Rspack** as the
single bundler. **Clean slate: no backward compat, delete the old configs outright,
restructure freely.** End goal:

- Fast core-app load; every viewer plugin lazy-loaded per file-extension (`viewerKind`).
- Incremental builds: changing one plugin rebuilds only that chunk, not the app.
- Dev mode that works both in the browser and inside WebView2.
- Production `viewer.pmbundle` (Ed25519 signed) — bundler-agnostic C++ host contract unchanged.

---

## Contract that must NOT break (C++ / pmbundle host)

Output dir `dist/bundles/viewer/` must contain:
- `viewer.html` — entry, startup script **inlined** (prod); lazy chunks stay external
- `viewer.bundle.js` — main/core chunk
- `viewer.[name].js` — lazy plugin chunks (from dynamic `import()`)
- `viewer.[name][ext]` — wasm + asset modules
- `viewer-tabler-icons/` — copied tabler icons

- `publicPath: ""` (root-relative — served from `https://pm-vw.localhost/`)
- `splitChunks: false` for the sync entry; `chunks: 'async'` for plugin dedup
- No prod source maps
- `import.meta.env.*` defines (full `pageEnv` set) + `__XBLOX_*` flags
- Monaco `new Worker(new URL(...))` workers emitted as assets
- WASM as `asset/resource`
- Zustand version split for R3F (`NormalModuleReplacementPlugin`)
- `dxf-viewer` needs `fullySpecified: false`
- Aliases: `@pm/shared`→`../shared`, `@pm/viewer`→`src`, `@`→`src`, `@/xblox`→`../xblox/src`, ~30 `@/*` page-editor paths, `three`, `robust-predicates`
- `resolve.modules`: viewer-next `node_modules`, xblox `node_modules`, default
- SWC compile `include`: `src`, `../shared`, `../xblox/src`

Signing + serve are unchanged: `scripts/web-app-bundle.mjs`, `web_bundle_host.cpp`.

---

## PHASE 1 — Install ✅

- [x] 1.1 `@rspack/core`, `@rspack/cli`, `@rspack/dev-server`, `@rspack/plugin-react-refresh`, `react-refresh` installed at latest
- [x] 1.2 `style-loader`, `css-loader`, `postcss-loader` kept; `@tailwindcss/postcss` already present
- [x] 1.3 Removed: `webpack`, `webpack-cli`, `esbuild-loader`, `html-webpack-plugin`, `html-inline-script-webpack-plugin`, `copy-webpack-plugin`, `vite` (rolldown), `@vitejs/plugin-react`, `@tailwindcss/vite`, `rollup-plugin-visualizer`. Deleted `webpack.config.cjs` and `vite.config.ts`.
- [x] 1.4 Inline-startup deferred to WebView2 phase — `HtmlRspackPlugin` used for both dev and embed; custom plugin needed for startup-inline only in prod

## PHASE 2 — Browser dev mode ✅

- [x] 2.1 `rspack.config.js` created: entry `src/embed.tsx`, template `embed.html`, full alias list, `resolve.modules`, `builtin:swc-loader` (tsx, es2022) with `include` for src/shared/xblox
- [x] 2.2 `DefinePlugin`: full `pageEnv` + individual `import.meta.env.*` + `__XBLOX_*` + `DEV/PROD/MODE/SSR`
- [x] 2.3 CSS pipeline: Tailwind v4 via `style-loader` → `css-loader` → `postcss-loader` (reads `postcss.config.cjs`)
- [x] 2.4 WASM `asset/resource`, Monaco `new URL` workers (native rspack support), `dxf-viewer` `fullySpecified:false`, zustand/R3F `NormalModuleReplacementPlugin`
- [x] 2.5 Dev server port 5180, `ReactRefreshRspackPlugin`, proxy rules ported (array format for rspack-dev-server v2), tabler icons via `setupMiddlewares`
- [x] 2.6 `npm run dev` → `rspack dev` (single path, no vite fallback)
- NOTE: d3-array/d3-scale version skew (pre-existing) → `exportsPresence: "warn"` (was silently broken under esbuild)

## PHASE 3 — Per-plugin lazy chunks ✅

- [x] 3.1 All static viewer panes in `ViewerApp.tsx` converted to `React.lazy()`: pdf, office, spreadsheet, video, image, html, text, editor, flow. `MarkdownViewer` stays in core.
- [x] 3.2 Named chunks via magic comments: `viewer.pdf.js`, `viewer.editor.js`, `viewer.threed.js`, `viewer.userpages.js`, `viewer.text.js`, `viewer.video.js`, `viewer.image.js`, `viewer.html.js`, `viewer.office.js`, `viewer.spreadsheet.js`, `viewer.flow.js`
- [x] 3.3 `optimization.splitChunks`: disabled in dev (speed), `chunks:'async'` + `viewer.shared` cacheGroup in prod
- [x] 3.4 `PluginSuspense` shared fallback wrapper added
- [x] 3.5 Scripts: `dev`, `build`, `build:embed`, `watch` wired

## PHASE 4 — Verify browser build ✅

- [x] 4.1 `npm run dev` → server up at `http://localhost:5180/`, compiled in 2.29s, React Refresh active
- [x] 4.2 `npm run build` → 0 errors, 7 warnings (d3 version skew only), all named plugin chunks emitted
- [x] 4.3 Dev file shim: `?file=relative/path` loads real files in browser via `/dev-file` endpoint
- [ ] 4.4 Open each viewer kind in browser → per-plugin chunk on demand, no dup React — **manual**
- [ ] 4.5 Edit one plugin file → only its chunk rebuilds — **manual**

---

## NEXT — WebView2 integration

- [x] 5.1 `build:embed` ported to Rspack: output `dist/bundles/viewer/`, `publicPath:""`, `viewer.html`, `viewer.bundle.js`, lazy `viewer.*.js` chunks, `viewer.*.wasm`, `viewer-tabler-icons/`, no source maps, full prod `pageEnv`. 15.6s build, 0 errors.
      - Custom `InlineEntryChunkPlugin` (emit hook) inlines `viewer.bundle.js` into `viewer.html` — lazy chunks stay external. (No Rspack equivalent of HtmlInlineScriptPlugin.)
- [x] 5.2 `viewer.html` verified: ends `…</script></body></html>`, 906 KB, no trailing external `<script src>` tag. Lazy plugin chunks present as sibling files.
- [x] 5.3 WebView2 dev mode ✅ — direct-navigate to rspack dev server (full HMR):
      - `@rspack/dev-server` on port 5180, `allowedHosts:'all'` + permissive CORS (already done)
      - `ViewerWebPanel.cpp`: `std::getenv("PM_VIEWER_DEV_URL")` checked at controller-ready.
        When set → skip `load_bundle_next_to_exe` + `serve_bundle`; `EnsureNavigated()`
        navigates directly to the URL. `Impl::dev_server_url` carries the value.
      - Zero prod impact: env var must be explicitly set; all three branches in
        `EnsureNavigated()`: dev URL → vhost bundle → NavigateToString fallback.
      - **Usage**: `set PM_VIEWER_DEV_URL=http://localhost:5180` then launch the app
        while `npm run dev` is running in `apps/viewer-next/`.
      - CLI arg `--viewer-dev[=URL]` wired: sets `PM_VIEWER_DEV_URL` via `_putenv_s` before `launch_ui_next`
        (registered in `pm_image_register_cli.cpp` with `implicit_val("http://localhost:5180")`;
        stored in `PmImageCliState::ui_viewer_dev_url`; applied in `pm_image_dispatch.cpp`)
      - Fallback: `rspack build --watch` + `PM_BUNDLE_ALLOW_UNSIGNED=1` (no HMR)
- [x] 5.4 Release build: `build:embed` → `bundle:viewer` → `viewer.pmbundle` (1393 entries, 39.5 MB) + `.sig` (Ed25519 verified ✓)
- [ ] 5.5 Run signed bundle in WebView2 — verify plugins lazy-load from inside pmbundle over `pm-vw.localhost`
- [x] 5.6 Monaco workers resolved ✅ — Rspack emits them as numbered async chunks (viewer.NNNN.js)
      alongside the named plugin chunks. The old duplicate problem was webpack-specific (AMD CDN
      loader + ESM double-import). With Rspack + `loader.config({ monaco })` there is one copy,
      served from bundle root — correct for the pmbundle virtual host.
- [x] 5.7 Root `package.json` scripts fixed ✅
      - `build:viewer-next:embed` was already correct (calls app's `build:embed` → rspack)
      - Added missing `buildf:web` alias → `build:web:all` (was referenced by `buildf` and `build` but undefined)
- [ ] 5.8 Repeat pattern for other apps (chat, settings, home, xblox, search)

---

## Open questions / risks

- Custom inline-startup plugin needed for prod embed (`HtmlInlineScriptPlugin` gap).
- Monaco duplicate worker chunks — investigate and deduplicate before pmbundle phase.
- Plugin isolation: `import()` + `splitChunks:'async'` gives incremental builds without Module Federation. Escalate to MF only if true independent plugin deploy is required.
- Free rein to restructure `src/` layout / aliases if it yields a cleaner plugin architecture.

$env:PM_VIEWER_DEV_URL = "http://localhost:5180"

http://localhost:5180/?file=README.md&theme=dark
http://localhost:5180/?file=docs/releases/v1.0.md&theme=dark
http://localhost:5180/?file=apps/viewer-next/src/pages/mock.page&theme=dark
http://localhost:5180/?file=path/to/model.stl&theme=dark
http://localhost:5180/?file=some/data.csv&viewer=spreadsheet&theme=dark


http://localhost:5180/?file=tests/3d/scad_to_step.py
http://localhost:5180/?file=tests/3d/extruders-en.xlsx
http://localhost:5180/?file=tests/3d/AR4_SG1_gear_fancy_render.png

http://localhost:5180/?file=tests/3d/AR4_SG1_gear_laser_cut.dxf
http://localhost:5180/?file=tests/3d/AR4_SG1_gear.step

npm run build:embed   → dist/bundles/viewer/ (rspack prod, 15.6s)
npm run bundle:viewer → dist/shared/viewer.pmbundle + .sig (signed, verified)

pixlwiz --viewer-dev
# Custom port
pixlwiz --viewer-dev="http://localhost:5180"
# Env var still works identically
$env:PM_VIEWER_DEV_URL = "http://localhost:5180"
pixlwiz
