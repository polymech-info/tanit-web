# remote

Tanit remote desktop / stream client (`@polymech/remote`). Rspack, Preact compat.

The page talks to the stream HTTP host: `/status`, `/sources`, `/mjpeg`, `/signal` (WebRTC), `/control`, `/transcribe`, `/speak`. Audio helpers live in [`src/remoteAudio.ts`](src/remoteAudio.ts).

Dev server: port **5175**. Embed writes a self-contained `remote.html` into the parent `dist/shared/` folder (not a `.pmbundle`). The CLI stream server loads that file.

## Develop

```bash
cd remote
npm install
npm run dev
```

Point the UI at a running Tanit stream endpoint (token and URL come from `/status`).

## Scripts

```text
npm run dev
npm run dev:embed
npm run build
npm run build:embed
```

Parent Tanit repo: `npm run update:remote`.

## Layout

| Path | Purpose |
|------|---------|
| [`src/PrototypeApp.tsx`](src/PrototypeApp.tsx) | Stream view, input, WebRTC / MJPEG fallback |
| [`src/embed.tsx`](src/embed.tsx) | Embed entry |
| [`src/remoteAudio.ts`](src/remoteAudio.ts) | WAV encode / playback helpers |
| [`rspack.config.js`](rspack.config.js) | Dev + single-file embed HTML |

Repo overview: [`../Readme.md`](../Readme.md).