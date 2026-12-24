# chat-next

Tanit chat UI (`@polymech/chat-next`). Built with Rspack, Preact compat, TanStack Router, and [`../shared`](../shared/).

Hosts:

| Host | Build | Entry HTML |
|------|--------|------------|
| Browser dev | `npm run dev` | `index.html` on port **5188** |
| WebView embed | `npm run build:embed` | `chat.html` → `dist/bundles/chat/` |
| Chrome side panel | `npm run build:chrome` | `side-panel.html` → `dist/extension/tanit-chrome/` |

`VITE_CHAT_HOST` is `dev`, `webview`, or `chrome`. A fourth mode, `web`, is for compiling this source into another host app (`registerWebChatTransport`).

## Develop

```bash
cd chat-next
npm install
npm run dev
```

Demo route: `npm run dev:demo` opens `/chat/demo`.

Optional compile-time flags (see [`.env.example`](.env.example)):

- `VITE_HAS_AGENTFLOW` — Agent-flow Chat / Log tabs
- `VITE_HAS_SESSION_REPORT` — Session Report tab

## Scripts

```text
npm run dev
npm run dev:embed
npm run build            # tsc --noEmit && rspack build
npm run build:embed
npm run build:chrome
npm run test:stream
npm run css:web-host     # regenerate web-host CSS for embedding chat in other pages
```

Parent Tanit repo: `npm run update:chat` (embed + signed `chat.pmbundle`). Chrome: `npm run build:tanit-chrome`.

## Layout

| Path | Purpose |
|------|---------|
| [`src/main.tsx`](src/main.tsx) | Boot: host API, theme, i18n, router |
| [`src/embed.tsx`](src/embed.tsx) | Embed entry (`import "@/main"`) |
| [`src/router.tsx`](src/router.tsx) | `/`, `/chat`, `/chat/$sessionId`, plus `chat.html` / `side-panel.html` |
| [`src/chat/`](src/chat/) | Home, session view, host navigation |
| [`src/pm-chat/`](src/pm-chat/) | Transcript, composer, workflows, Chrome helpers |
| [`rspack.config.js`](rspack.config.js) | Dev, embed, and Chrome builds |

Shared pieces: [`../shared/chat`](../shared/chat/), [`../shared/web/hostBridge.ts`](../shared/web/hostBridge.ts), [`../shared/i18n`](../shared/i18n/).

Repo overview: [`../Readme.md`](../Readme.md).