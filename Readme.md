# tanit-web

Tanit web applications. This folder is its own git repo (`tanit-web`) and sits at `apps/` inside the Tanit desktop checkout.

Every app here is a Tanit UI: React/TypeScript (or Preact), **Rspack**, Tailwind, and code from [`shared/`](shared/). Production builds are loaded by the native host in a WebView2 panel, or served as a single HTML page / Chrome extension.

## Layout

| Path | npm name | Role |
|------|----------|------|
| [`chat-next/`](chat-next/) | `@polymech/chat-next` | Chat panel. Also builds the Chrome side panel (`--env chrome`). |
| [`viewer-next/`](viewer-next/) | `@polymech/viewer-next` | File viewer workbench, plus per-kind slices (page, text, PDF, 3D, video, audio, base). |
| [`settings/`](settings/) | `@polymech/settings` | Settings, setup wizard, services, devices, custom commands. |
| [`search/`](search/) | `@polymech/search` | Search UI. Shared widget lives in [`shared/search/`](shared/search/). |
| [`xblox/`](xblox/) | `@polymech/xblox` | Block / flow editor. |
| [`shell/`](shell/) | `@polymech/shell` | Embedded terminal (xterm.js). |
| [`perfui/`](perfui/) | `@polymech/perfui` | Performance HUD and logs. Lean Preact app. |
| [`remote/`](remote/) | `@polymech/remote` | Remote desktop / stream client. Embed writes `dist/shared/remote.html`. |
| [`tanit-chrome/`](tanit-chrome/) | `@polymech/tanit-chrome` | Chrome MV3 extension (DOM inspect, native messaging). Details in [`tanit-chrome/README.md`](tanit-chrome/README.md). |
| [`shared/`](shared/) | — | Cross-app source: host bridge, i18n, theme, UI kit, settings/search/chat/xblox helpers. Not an npm package. |
| [`native/`](native/) | — | Small C helpers for native sample windows (theme / translucency). Not a web app. |

Each web app is a private npm package named after its folder (`@polymech/<folder>`). Install and run scripts **inside that app folder**. There is no workspace root `package.json` here. `shared/` and `native/` are not npm packages.

## Shared patterns

Apps follow the same shape. Copy an existing app when adding a new one.

### Package scripts

Typical `package.json` scripts:

```text
npm run dev            # Rspack dev server
npm run dev:embed      # same UI, embed entry / HTML
npm run build          # tsc --noEmit && rspack build
npm run build:embed    # production WebView bundle
```

`perfui` skips `tsc` on `build`. `tanit-chrome` has `build` / `watch` only. `viewer-next` adds `build:embed:<slice>` scripts. `xblox` adds `build:widget`. `chat-next` adds `build:chrome`.

### Rspack

Each app has its own [`rspack.config.js`](chat-next/rspack.config.js):

- `builtin:swc-loader` for `.ts` / `.tsx` (and shared sources)
- CSS via `style-loader` → `css-loader` → `postcss-loader`, Tailwind v4 in [`postcss.config.cjs`](chat-next/postcss.config.cjs)
- `HtmlRspackPlugin` from `index.html` (dev) or `embed.html` (embed)
- React Refresh in development
- `react` / `react-dom` aliased to **Preact compat** (except `viewer-next` and `tanit-chrome`, which stay on React)
- Path aliases:
  - `@` → `src`
  - `@pm/shared` → `../shared`
  - `@/components/ui`, `@/lib`, `@/hooks` → shared UI / utils where the app uses them

TypeScript configs map `@pm/shared/*` to `../shared/*`. Most apps extend [`chat-next/base.json`](chat-next/base.json).

### Entries

| File | Use |
|------|-----|
| `src/main.tsx` | Browser dev server |
| `src/embed.tsx` | Native WebView / embed build. Usually `import "@/main"` |
| `embed.html` | Embed HTML shell (theme seed, boot probe, `#root`) |
| `index.html` | Dev HTML shell |

Boot code typically calls `installPolyMechHostApi()` and `installHostColorSchemeBridge()` from [`shared/web/hostBridge.ts`](shared/web/hostBridge.ts) and [`shared/theme/colorScheme.ts`](shared/theme/colorScheme.ts). The host talks over `window.chrome.webview.postMessage`. Browser `npm run dev` runs without that host; apps keep a mock / local path for UI work.

### Shared source

Import shared modules; do not copy them into an app.

| Area | Path |
|------|------|
| Host IPC, RPC, boot probe | [`shared/web/`](shared/web/) |
| shadcn-style primitives | [`shared/components/ui/`](shared/components/ui/) |
| Settings / provider / command UI | [`shared/components/`](shared/components/) |
| i18n (`en`, `de`, `fr`, `es`, `it`, `ar`, `zh`) | [`shared/i18n/`](shared/i18n/) |
| Theme | [`shared/theme/`](shared/theme/) |
| Search widget | [`shared/search/`](shared/search/) |
| Chat composer pieces | [`shared/chat/`](shared/chat/) |
| XBlox manifest / variables | [`shared/xblox/`](shared/xblox/) |
| Custom commands | [`shared/customCommands/`](shared/customCommands/) |
| Inspect protocol (Chrome + chat) | [`shared/inspect/`](shared/inspect/) |

App-local `src/components/ui/` copies exist in some apps; new shared UI belongs in `shared/components/ui/`.

Tailwind `@source` must include both the app and `../shared`, for example:

```css
@import "tailwindcss";
@source "./**/*.{tsx,ts}";
@source "../../shared/**/*.{tsx,ts}";
```

### Dev ports

| App | Port |
|-----|------|
| `remote` | 5175 |
| `viewer-next` | 5180 |
| `settings` | 5182 |
| `search` | 5185 |
| `shell` | 5186 |
| `chat-next` | 5188 |
| `xblox` | 5193 (embed dev 5195) |
| `perfui` | 5199 |

## Develop

From this repo (or from `apps/<name>` in the Tanit checkout):

```bash
cd chat-next
npm install
npm run dev
```

Open the port from the table above. For a WebView-shaped build without packing:

```bash
npm run build:embed
```

Embed output for the pmbundle apps lands in the **parent** Tanit tree at `dist/bundles/<app>/` (`chat`, `viewer`, `settings`, …). That path assumes this repo is checked out as `…/pixlwiz/apps`.

## Ship into Tanit

The parent Tanit repo packs embed output. From the Tanit root:

```bash
npm run update:chat
npm run update:settings
npm run update:search
npm run update:xblox
npm run update:perfui
npm run update:shell
npm run update:viewer
npm run update:remote
npm run build:tanit-chrome
```

`update:*` runs `build:embed` (or the viewer slices), then `scripts/web-app-bundle.mjs`, which writes a signed `dist/shared/<app>.pmbundle`. The C++ host verifies the signature and serves the app from memory on a `*.localhost` origin:

| Bundle | Origin |
|--------|--------|
| `chat.pmbundle` | `https://pm-chat.localhost/` |
| `settings.pmbundle` | `https://pm-settings.localhost/` |
| `search.pmbundle` | `https://pm-search.localhost/` |
| `xblox.pmbundle` | `https://pm-xblox.localhost/` |
| `shell.pmbundle` | `https://pm-shell.localhost/` |
| `perfui.pmbundle` | `https://pm-perfui.localhost/` |
| `viewer.pmbundle` / `viewer-*.pmbundle` | `https://pm-vw.localhost/` and `pm-vw-<kind>.localhost` |

`remote` is the exception: embed writes a self-contained `dist/shared/remote.html` for the stream HTTP host. `tanit-chrome` writes `dist/extension/tanit-chrome/`; chat’s Chrome build adds `side-panel.html` there.

## Add an app

1. New folder with `package.json`, `rspack.config.js`, `tsconfig.json`, `postcss.config.cjs`, `index.html`, `embed.html`, `src/main.tsx`, `src/embed.tsx`.
2. Alias `@pm/shared`, compile `../shared` with SWC, point Tailwind `@source` at shared.
3. Use the host bridge and shared theme / i18n.
4. Pick an unused dev port.
5. In the Tanit parent repo: embed output dir, `build:<app>:embed`, bundle slug, virtual host, and WebView panel.

## Per-app notes

- **chat-next** — three hosts: dev server, WebView embed (`VITE_CHAT_HOST=webview`), Chrome side panel (`chrome`). `web` is for compiling chat source into other host apps.
- **viewer-next** — full viewer plus slices so each file kind can load a smaller bundle. See [`viewer-next/rspack.md`](viewer-next/rspack.md).
- **xblox** — embed inlines the entry into `xblox.html`; Monaco / Mermaid stay async chunks. Size notes: [`xblox/rspack.md`](xblox/rspack.md).
- **shell** — `npm run dev:pty` starts a local node-pty WebSocket server for browser testing.
- **search** — `/playground` is the SearchWidget harness. Widget docs: [`shared/search/README.md`](shared/search/README.md).
- **perfui** — Preact directly (`@shared` alias). No Tailwind pipeline.
- **tanit-chrome** — unpacked extension; native host registration is documented in that folder’s README.

Each package README covers that app's scripts, layout, and host contract. Shared import rules are in [`shared/readme.md`](shared/readme.md).
