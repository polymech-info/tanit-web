# Tanit Chrome extension

Package: `@polymech/tanit-chrome`.

Local Manifest V3 scaffold for the Tanit DOM inspector.

Local package (this folder):

```text
npm install
npm run build
npm run watch
```

Repo overview: [`../Readme.md`](../Readme.md).

## Icons

Chrome does not load SVG for extension icons. `branding/logo.svg` is the source
mark (a Canva PNG wrapped in SVG). `node branding/export-icons.mjs` crops the
black canvas, knocks the outer background out to transparency, and writes the
PNG sizes Manifest V3 actually uses:

| File | Where Chrome shows it |
| --- | --- |
| `icon-16.png` | Toolbar on a standard display |
| `icon-32.png` | Toolbar on a high-DPI display |
| `icon-48.png` | `chrome://extensions` card |
| `icon-128.png` | Install dialog and the Chrome Web Store |

`manifest.json` points `icons` and `action.default_icon` at `icons/icon-*.png`.
The rspack build copies those four files into `dist/extension/tanit-chrome/icons/`.

## Side panel

The toolbar popup stays the bridge status. Chat is the Chrome side panel
(`side-panel.html`), built from `apps/chat-next` with `--env chrome`. That is
the third chat host, beside the dev server and the in-app WebView embed.

`npm run build:tanit-chrome` builds the extension, then writes the side panel
into the same unpacked folder. The popup **Open chat** button calls
`chrome.sidePanel.open`. The panel can ask the service worker for native-host
status. It does not start the agent.

## Console from the command line

Extension logs do not show up in the terminal that ran the build. Chrome keeps
the service worker, popup, and side panel consoles inside the browser.

```text
npm run chrome:console
```

That starts a separate Chrome with `dist/extension/tanit-chrome` loaded and
prints those consoles here until Ctrl+C. It also opens `side-panel.html` so
chat-panel logs appear without clicking the toolbar. Lines are prefixed
`[service-worker]`, `[side-panel]`, or `[popup]`.

Your already-open Chrome is a different process. Its extension consoles stay in
`chrome://extensions` → tanit chat → Service worker, and in the side panel's
own DevTools (right-click the panel → Inspect).

## Development paths

- Source: `apps/tanit-chrome`
- Unpacked extension: `dist/extension/tanit-chrome`
- Communication test: `tests/orchestrator/test-tanit-chrome.mjs`

The committed public `manifest.key` keeps the unpacked extension ID stable. It is
not a secret or a Web Store signing key.

## Commands

From the repository root (developers):

```text
npm run build:tanit-chrome
npm run build:cpp
npm run install:tanit-chrome          # dev registry helper (same as tanit-cli installer chrome)
npm run test:tanit-chrome
```

## End-user setup (no npm)

Shipped Tanit installs include `extension/tanit-chrome/` beside `win-x64/`.

**Once per Windows user:**

1. Double-click **`register-native-host.bat`** in the extension folder, **or** run:
   ```text
   win-x64\tanit-cli.exe installer chrome
   ```
2. In Chrome: **Load unpacked** → select that same `extension/tanit-chrome` folder (see `CHROME-SETUP.txt`).

**Verify:**

```text
win-x64\tanit-cli.exe installer chrome --verify
win-x64\tanit-cli.exe assistant chrome-inspect status --json
```

Full install (`tanit-cli installer`) also registers the native host automatically.

Real Chrome install registers the native host under
`dist/extension/tanit-chrome/com.polymech.tanit.chrome.json` and
`HKCU\Software\Google\Chrome\NativeMessagingHosts\com.polymech.tanit.chrome`.
The native host binary ships beside the extension at
`dist/extension/tanit-chrome/tanit-chrome-host.exe` (built by `npm run build:cpp`).
The unpacked extension must still be loaded once per profile via
**Load unpacked** (or use `install:tanit-chrome:launch` for a session load).

The communication test uses Puppeteer's pinned Chrome for Testing download. It
loads the unpacked extension, opens its internal harness page, and verifies
request/response messaging with the MV3 service worker.

This phase verifies a versioned ping/status/DOM protocol through:

- the internal harness page (`npm run test:tanit-chrome`)
- the Assistant CLI bridge (`npm run test:assistant-chrome:build`)
- real Chrome dev install (`npm run install:tanit-chrome`)

See also: [`docs/inspect-next-cdp.md`](../../docs/inspect-next-cdp.md) for architecture diagrams and xblox picker usage.

## Troubleshooting "native messaging host not found"

Host name must be exactly **`com.polymech.tanit.chrome`** (Tanit uses `connectNative`, not one-shot `sendNativeMessage`, but the registry rules are the same).

**On each machine:**

1. `npm run build:cpp && npm run build:tanit-chrome`
2. `npm run install:tanit-chrome`
3. Load unpacked from `dist/extension/tanit-chrome`
4. `node scripts/install-tanit-chrome.mjs --verify`

**Common causes:**

| Symptom | Cause |
|--------|--------|
| Host not found | Registry key missing — `install:tanit-chrome` not run on that PC |
| Host not found | Registry manifest path still points at another machine / user |
| Access forbidden | Extension ID ≠ `hophhmifpnfjlknfgofjpbpgmahkhmhh` (wrong unpacked load) |
| Communicating error | `tanit-chrome-host.exe` missing at path in host JSON |

**Windows registry (Google Chrome):**

```
HKCU\Software\Google\Chrome\NativeMessagingHosts\com.polymech.tanit.chrome
  (default) → C:\...\dist\extension\tanit-chrome\com.polymech.tanit.chrome.json
```

**Debug in Chrome:** extension popup shows `lastError` + hint; service worker console logs `[tanit-chrome] native host`.

Edge / Brave / Chromium need their own registry paths — this installer registers **Google Chrome** only.
