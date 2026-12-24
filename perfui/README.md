# perfui

Tanit performance HUD (`@polymech/perfui`). Lean Preact app: uPlot charts, host ticks, and a logs page. No Tailwind pipeline.

Dev server: port **5199**. Embed inlines the entry into `perfui.html` under `dist/bundles/perfui/`. Parent packs `perfui.pmbundle` (`https://pm-perfui.localhost/`).

## Develop

```bash
cd perfui
npm install
npm run dev
```

## Scripts

```text
npm run dev
npm run dev:embed
npm run build
npm run build:embed
```

Parent Tanit repo: `npm run update:perfui`.

## Layout

| Path | Purpose |
|------|---------|
| [`src/main.tsx`](src/main.tsx) | Charts, stats, host RPC |
| [`src/LogsPage.tsx`](src/LogsPage.tsx) | App log viewer |
| [`rspack.config.js`](rspack.config.js) | Preact aliases; `@shared` → `../shared` |

Host bridge: [`../shared/web/hostBridge.ts`](../shared/web/hostBridge.ts). i18n: [`../shared/i18n`](../shared/i18n/).

Repo overview: [`../Readme.md`](../Readme.md).