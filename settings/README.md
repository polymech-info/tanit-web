# settings

Tanit settings UI (`@polymech/settings`). Rspack, Preact compat, TanStack Router with **hash history**, shared settings panels from [`../shared`](../shared/).

Dev server: port **5182**. Embed writes `settings.html` + `settings.bundle.js` to `dist/bundles/settings/`. Parent packs `settings.pmbundle` and serves it at `https://pm-settings.localhost/`.

## Develop

```bash
cd settings
npm install
npm run dev
```

Hash routes match [`src/settings/routes.ts`](src/settings/routes.ts): `#/general`, `#/devices`, `#/wizard`, `#/providers`, `#/chat`, `#/commands`, `#/mcp`, `#/models`, `#/services`, and the other sections listed there.

## Scripts

```text
npm run dev
npm run dev:embed
npm run build            # tsc --noEmit && rspack build
npm run build:embed      # tabler filled manifest, then embed bundle
npm run analyze
npm run analyze:embed
```

Parent Tanit repo: `npm run update:settings`.

## Layout

| Path | Purpose |
|------|---------|
| [`src/main.tsx`](src/main.tsx) | Settings shell, host RPC, section panels |
| [`src/embed.tsx`](src/embed.tsx) | Embed entry |
| [`src/settings/routes.ts`](src/settings/routes.ts) | Hash routes and tab ids |
| [`src/settings/`](src/settings/) | Wizard, devices, services, commands, security, … |
| [`rspack.config.js`](rspack.config.js) | Dev + embed; aliases `@pm/shared` and `@pm/viewer` |

`build:embed` runs [`scripts/generate-tabler-filled-manifest.mjs`](scripts/generate-tabler-filled-manifest.mjs) first.

Repo overview: [`../Readme.md`](../Readme.md).