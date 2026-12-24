# shell

Tanit embedded terminal (`@polymech/shell`). xterm.js in a WebView2 panel, Rspack, Preact compat.

Production host: signed `shell.pmbundle` at `https://pm-shell.localhost/`. Native PTY lives in the C++ console host. Browser dev can use demo echo mode or the local node-pty server.

Dev server: port **5186**.

## Develop

```bash
cd shell
npm install
npm run dev          # demo mode (echo)
npm run dev:pty      # PTY server + dev server
```

PTY server alone: `npm run server` (`ws://localhost:8080`, override with `SHELL_SERVER_PORT`). Custom URL: `VITE_PTY_WS_URL`.

## Scripts

```text
npm run dev
npm run dev:pty
npm run dev:embed
npm run build
npm run build:embed
npm run server
```

Parent Tanit repo: `npm run update:shell`.

## Layout

| Path | Purpose |
|------|---------|
| [`src/main.tsx`](src/main.tsx) | Boot, host messages, default shell |
| [`src/embed.tsx`](src/embed.tsx) | Embed entry |
| [`src/shell/ShellPanel.tsx`](src/shell/ShellPanel.tsx) | Terminal UI |
| [`src/shell/Terminal.tsx`](src/shell/Terminal.tsx) | xterm.js wrapper |
| [`src/shell/shellStore.ts`](src/shell/shellStore.ts) | Zustand shells + settings |
| [`src/shell/consoleRun.ts`](src/shell/consoleRun.ts) | Host `console_run` / PTY messages |
| [`src/shell/usePtyWebSocket.ts`](src/shell/usePtyWebSocket.ts) | Browser PTY client |
| [`server/pty-server.cjs`](server/pty-server.cjs) | Local node-pty WebSocket server |

## Host messages

Outgoing (UI → host): `shell_start`, `shell_data`, `shell_resize`, `shell_close`, `shell_copy`, `shell_paste`, `shell_open_link`, `shell_open_url`, `shell_run_exit`.

Incoming: `shell_ready`, `shell_output`, `shell_exit`, `cweb_theme`, and bus payloads `console_run` / `console_insert`.

Repo overview: [`../Readme.md`](../Readme.md).