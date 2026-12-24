# viewer-next

Tanit file viewer (`@polymech/viewer-next`). Rspack + React (this app keeps React; most sibling apps alias Preact). Heavy viewers load as async chunks.

Dev server: port **5180**, opens `/viewer/page?theme=dark`. Full embed writes `dist/bundles/viewer/`. Slice embeds write `dist/bundles/viewer-<kind>/`. Parent packs signed `viewer.pmbundle` / `viewer-*.pmbundle` and serves them on `pm-vw.localhost` / `pm-vw-<kind>.localhost`.

## Develop

```bash
cd viewer-next
npm install
npm run dev
```

Browser dev can open a file with `?file=` (see `installDevFileShim`). The C++ host sets `viewerKind` for the open file.

Viewer kinds include markdown, text, editor, image, PDF, office, spreadsheet, HTML, video, audio, 3D, and page (`/viewer/page`).

## Scripts

```text
npm run dev
npm run build
npm run build:embed
npm run build:embed:page
npm run build:embed:text
npm run build:embed:pdf
npm run build:embed:3d
npm run build:embed:video
npm run build:embed:audio
npm run build:embed:base
npm run build:embed:slices
```

Parent Tanit repo: `npm run update:viewer` (slices + pack).

## Layout

| Path | Purpose |
|------|---------|
| [`src/embed.tsx`](src/embed.tsx) | Full viewer embed entry |
| [`src/shell/ViewerApp.tsx`](src/shell/ViewerApp.tsx) | Toolbar + lazy viewer panes |
| [`src/viewers/`](src/viewers/) | Per-kind viewers (markdown, PDF, 3D, Monaco, …) |
| [`src/bundles/`](src/bundles/) | Slice embed entries |
| [`src/pages/`](src/pages/) | Page editor / PixlWiz page surface |
| [`src/UserPage/`](src/UserPage/) | View-only page renderer |
| [`src/bridge/`](src/bridge/) | Host bridge |

Rspack / pmbundle contract: [`rspack.md`](rspack.md).

Repo overview: [`../Readme.md`](../Readme.md).