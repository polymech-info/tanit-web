# xblox

Tanit block / flow editor (`@polymech/xblox`). Rspack, Preact compat, React Query, React Flow.

Dev server: port **5193** (`npm run dev`) or **5195** (`npm run dev:embed`). Embed inlines the entry into `xblox.html` under `dist/bundles/xblox/`. Parent packs `xblox.pmbundle` (`https://pm-xblox.localhost/`).

## Develop

```bash
cd xblox
npm install
npm run dev
```

Feature flags live in [`.env`](.env) / [`.env.production`](.env.production) (`VITE_XBLOX_PANEL_*`, `VITE_XBLOX_ACTION_*`). Wiring is on by default in standalone dev.

## Scripts

```text
npm run dev
npm run dev:embed
npm run build
npm run build:embed
npm run build:widget     # embeddable XbloxWidget bundle
npm run analyze:embed
npm run tests:web-runtime
```

Parent Tanit repo: `npm run update:xblox` (also rebuilds tanit-chrome).

## Layout

| Path | Purpose |
|------|---------|
| [`src/PrototypeApp.tsx`](src/PrototypeApp.tsx) | Editor shell: palette, properties, wiring, logs, diagrams |
| [`src/xblox/`](src/xblox/) | Builder UI, host bridge, wiring, web runtime |
| [`src/schema/`](src/schema/) | Blocks file schema |
| [`src/widget.tsx`](src/widget.tsx) | `XbloxWidget` mount API |
| [`../shared/xblox/`](../shared/xblox/) | Manifest, variables, runtime helpers |

Bundle size notes: [`rspack.md`](rspack.md).

Repo overview: [`../Readme.md`](../Readme.md).