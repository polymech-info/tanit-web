# shared

Cross-app source for the Tanit web apps. This folder is not an npm package. Each app aliases it:

- `@pm/shared` → `../shared` (most apps)
- `@shared` → `../shared` (`perfui`)

Rspack compiles these files with the app (`builtin:swc-loader` include `../shared`). TypeScript maps `@pm/shared/*` to `../shared/*`. Tailwind `@source` in each app must include `../../shared/**/*.{tsx,ts}`.

## Areas

| Path | Purpose |
|------|---------|
| [`web/`](web/) | Host bridge (`hostBridge.ts`), boot probe, external URLs, changes bridge |
| [`theme/`](theme/) | Color scheme + host theme messages |
| [`i18n/`](i18n/) | Locales: `en`, `de`, `fr`, `es`, `it`, `ar`, `zh` |
| [`components/ui/`](components/ui/) | Shared primitives (button, dialog, tabs, …) |
| [`components/`](components/) | Settings, provider, logs, security, shortcuts, … |
| [`settings/`](settings/) | Settings RPC, catalogs, feature policy |
| [`providers/`](providers/) | Chat / media provider catalog and client |
| [`customCommands/`](customCommands/) | Command types, CLI args, variables |
| [`search/`](search/) | [`SearchWidget`](search/README.md) and results UI |
| [`chat/`](chat/) | Composer editor and session helpers |
| [`xblox/`](xblox/) | Manifest fields, variables, runtime helpers |
| [`inspect/`](inspect/) | Chrome / chat DOM inspect protocol |
| [`markdown/`](markdown/) | Markdown media helpers |
| [`viewer/`](viewer/) | Locate / open-path types |
| [`widgets/`](widgets/) | Command widgets |
| [`lib/utils.ts`](lib/utils.ts) | `cn()` and small UI helpers |

Import from shared. New UI used by more than one app belongs here.

Repo overview: [`../Readme.md`](../Readme.md).