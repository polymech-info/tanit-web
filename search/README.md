# search

Tanit search UI (`@polymech/search`). Rspack, Preact compat, TanStack Router with hash history.

The results UI is [`SearchWidget`](../shared/search/README.md) from `../shared/search`. This app owns host RPC, mock data for browser dev, and the `/playground` harness.

Dev server: port **5185**. Embed writes `search.html` to `dist/bundles/search/`. Parent packs `search.pmbundle` (`https://pm-search.localhost/`).

## Develop

```bash
cd search
npm install
npm run dev
```

- `/` — search app
- `/playground` — SearchWidget harness (`npm run dev:playground`)

Without a WebView host, [`src/mock_search_host.ts`](src/mock_search_host.ts) serves mock hits.

## Scripts

```text
npm run dev
npm run dev:playground
npm run dev:embed
npm run build
npm run build:embed
```

Parent Tanit repo: `npm run update:search`.

## Layout

| Path | Purpose |
|------|---------|
| [`src/SearchApp.tsx`](src/SearchApp.tsx) | Hosted search container |
| [`src/SearchPlayground.tsx`](src/SearchPlayground.tsx) | Widget playground |
| [`src/router.tsx`](src/router.tsx) | `/` and `/playground` |
| [`src/embed.tsx`](src/embed.tsx) | Embed entry |
| [`../shared/search/`](../shared/search/) | Shared widget, results, collect pills |

Repo overview: [`../Readme.md`](../Readme.md).