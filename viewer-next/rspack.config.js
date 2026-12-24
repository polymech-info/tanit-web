import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { rspack } from "@rspack/core";
import { ReactRefreshRspackPlugin } from "@rspack/plugin-react-refresh";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveD3ArrayDir() {
  const root = path.resolve(__dirname, "node_modules");
  const candidates = [
    path.join(root, "d3-array"),
    path.join(root, "d3", "node_modules", "d3-array"),
    path.join(root, "d3-contour", "node_modules", "d3-array"),
  ];
  for (const dir of candidates) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
      if (String(pkg.version).startsWith("3.")) return dir;
    } catch {
      // try next candidate
    }
  }
  return candidates[1];
}

const d3ArrayDir = resolveD3ArrayDir();

const tablerFilledDir = path.resolve(__dirname, "../../packages/tabler-icons/icons/filled");

// R3F 8 ships its own nested Zustand 3 copy; redirect imports from inside R3F
// to that copy so the top-level Zustand 5 (used by page-editor) stays separate.
const r3fZustandPath = path.resolve(
  __dirname,
  "node_modules/@react-three/fiber/node_modules/zustand",
);

// ---------------------------------------------------------------------------
// Feature flags baked into the bundle at compile time.
// Full set for both dev and embed prod — keeps behaviour identical.
// ---------------------------------------------------------------------------
const pageEnv = {
  VITE_PAGE_EDITOR_ENV: "local",
  VITE_PAGE_EDITOR_ENABLE_EDIT_MODE: "false",
  VITE_PAGE_EDITOR_ENABLE_AI_LAYOUT: "false",
  VITE_PAGE_EDITOR_ENABLE_AI_ASSISTANT: "false",
  VITE_PAGE_EDITOR_ENABLE_CATEGORIES: "false",
  VITE_PAGE_EDITOR_ENABLE_TYPES: "false",
  VITE_PAGE_EDITOR_ENABLE_VARIABLES: "true",
  VITE_PAGE_EDITOR_ENABLE_I18N: "false",
  VITE_PAGE_EDITOR_ENABLE_PAGE_TRANSLATIONS: "false",
  VITE_PAGE_EDITOR_ENABLE_WIDGET_TRANSLATIONS: "false",
  VITE_PAGE_EDITOR_ENABLE_EMAIL: "false",
  VITE_PAGE_EDITOR_ENABLE_EMAIL_PREVIEW: "false",
  VITE_PAGE_EDITOR_ENABLE_EMAIL_SEND: "false",
  VITE_PAGE_EDITOR_ENABLE_PARENT_PICKER: "false",
  VITE_PAGE_EDITOR_ENABLE_CHILD_PAGES: "false",
  VITE_PAGE_EDITOR_ENABLE_LAYOUT_IMPORT_EXPORT: "false",
  VITE_PAGE_EDITOR_ENABLE_LAYOUT_TEMPLATES: "false",
  VITE_PAGE_EDITOR_ENABLE_WIDGET_SNIPPETS: "false",
  VITE_PAGE_EDITOR_ENABLE_PAGE_CARD_WIDGET: "true",
  VITE_PAGE_EDITOR_ENABLE_MENU_WIDGET: "false",
  VITE_PAGE_EDITOR_ENABLE_FEED_WIDGETS: "false",
  VITE_PAGE_EDITOR_ENABLE_MEDIA_WIDGETS: "true",
  VITE_PAGE_EDITOR_ENABLE_VFS: "true",
  VITE_PAGE_EDITOR_ENV: "local",
  VITE_PAGE_EDITOR_ENABLE_SUPPORT_CHAT_WIDGET: "false",
  VITE_PAGE_EDITOR_ENABLE_COMPETITORS_MAP_WIDGET: "false",
  VITE_VIEWER_SOURCE_PAGE_STANDALONE: "true",
  // Set to "standard" to disable the optional Beautiful Mermaid renderer.
  VITE_VIEWER_MARKDOWN_MERMAID_RENDERER:
    process.env.VITE_VIEWER_MARKDOWN_MERMAID_RENDERER === "standard" ? "standard" : "beautiful",
  VITE_SERVER_IMAGE_API_URL:
    process.env.VITE_SERVER_IMAGE_API_URL || "https://tanit.polymech.info",
  VITE_PAGE_HOME_WIDGETS: "true",
};

// Expand to individual `import.meta.env.VITE_*` defines so tree-shaking works.
const pageEnvDefines = Object.fromEntries(
  Object.entries(pageEnv).map(([k, v]) => [`import.meta.env.${k}`, JSON.stringify(v)]),
);

const xbloxFeatureDefines = {
  __XBLOX_PANEL_COMMAND_STRIP__: JSON.stringify(false),
  __XBLOX_PANEL_DEBUG__: JSON.stringify(false),
  __XBLOX_PANEL_PALETTE__: JSON.stringify(true),
  __XBLOX_PANEL_PROPERTIES__: JSON.stringify(true),
  __XBLOX_PANEL_RUN_LOG__: JSON.stringify(true),
  __XBLOX_PANEL_HELP__: JSON.stringify(true),
  __XBLOX_PANEL_MERMAID__: JSON.stringify(false),
  __XBLOX_PANEL_WIRING__: JSON.stringify(false),
  __XBLOX_ACTION_SAVE__: JSON.stringify(false),
  __XBLOX_ACTION_RUN__: JSON.stringify(true),
  __XBLOX_ACTION_RUN_CHAIN__: JSON.stringify(true),
  __XBLOX_ACTION_STOP__: JSON.stringify(false),
  __XBLOX_ACTION_CLEAR_RUN_STATE__: JSON.stringify(true),
  __XBLOX_ACTION_LOOP__: JSON.stringify(false),
  __XBLOX_ACTION_UNDO_REDO__: JSON.stringify(false),
  __XBLOX_ACTION_CLIPBOARD__: JSON.stringify(true),
  __XBLOX_ACTION_DELETE__: JSON.stringify(true),
  __XBLOX_ACTION_MOVE__: JSON.stringify(true),
  __XBLOX_ACTION_NAVIGATE__: JSON.stringify(true),
  __XBLOX_ACTION_SEARCH__: JSON.stringify(true),
  __XBLOX_ACTION_THEME__: JSON.stringify(false),
  __XBLOX_ACTION_MERMAID_FULLSCREEN__: JSON.stringify(false),
  __XBLOX_ACTION_PROPERTIES_DIALOG__: JSON.stringify(true),
};

// ---------------------------------------------------------------------------
// Alias list — mirrors both old webpack.config.cjs and vite.config.ts exactly.
// ---------------------------------------------------------------------------
const aliases = {
  // client-pages shims (imported as relative paths from the shared page lib)
  "./client-pages$": path.resolve(__dirname, "src/page-shims/client-pages.ts"),
  "../client-pages$": path.resolve(__dirname, "src/page-shims/client-pages.ts"),
  "../../client-pages$": path.resolve(__dirname, "src/page-shims/client-pages.ts"),
  // cross-app packages
  "@polymech/shared": path.resolve(__dirname, "src/page-shims/polymech-shared.ts"),
  "@pm/shared": path.resolve(__dirname, "../shared"),
  "@pm/viewer": path.resolve(__dirname, "src"),
  // pinned node_modules
  "robust-predicates/umd/orient2d.min.js": path.resolve(
    __dirname,
    "node_modules/robust-predicates/umd/orient2d.min.js",
  ),
  // xblox cross-compile
  "@/components/logs": path.resolve(__dirname, "../xblox/src/components/logs"),
  "@/components/json": path.resolve(__dirname, "../xblox/src/components/json"),
  "@/components/ui/tabs": path.resolve(__dirname, "../xblox/src/components/ui/tabs.tsx"),
  "@/schema": path.resolve(__dirname, "../xblox/src/schema"),
  "@/xblox": path.resolve(__dirname, "../xblox/src/xblox"),
  // page-editor paths
  "@/actions": path.resolve(__dirname, "src/pages/actions"),
  "@/components/SEO": path.resolve(__dirname, "src/page-shims/SEO.tsx"),
  "@/components": path.resolve(__dirname, "src/pages/components"),
  "@/constants": path.resolve(__dirname, "src/pages/constants.ts"),
  "@/contexts": path.resolve(__dirname, "src/pages/contexts"),
  "@/hooks/useAuth": path.resolve(__dirname, "src/page-shims/useAuth.ts"),
  "@/hooks/usePromptHistory": path.resolve(__dirname, "src/page-shims/usePromptHistory.ts"),
  "@/hooks": path.resolve(__dirname, "src/pages/hooks"),
  "@/i18n": path.resolve(__dirname, "src/pages/i18n.tsx"),
  "@/image-api": path.resolve(__dirname, "src/pages/image-api.ts"),
  "@/lib": path.resolve(__dirname, "src/pages/lib"),
  "@/llm": path.resolve(__dirname, "src/pages/llm"),
  "@/Logger": path.resolve(__dirname, "src/pages/Logger.ts"),
  "@/modules/pages/client-pages": path.resolve(__dirname, "src/page-shims/client-pages.ts"),
  "@/modules/pages/widgets/registerPageWidgets": path.resolve(
    __dirname,
    "src/page-shims/registerPageWidgets.ts",
  ),
  "@/modules": path.resolve(__dirname, "src/pages/modules"),
  "@/player": path.resolve(__dirname, "src/pages/player"),
  "@/store": path.resolve(__dirname, "src/pages/store"),
  "@/styles": path.resolve(__dirname, "src/pages/styles"),
  "@/types": path.resolve(__dirname, "src/pages/types.ts"),
  "@/utils": path.resolve(__dirname, "src/pages/utils"),
  // catch-all (must be last)
  "@": path.resolve(__dirname, "src"),
  // Single physical copy of three for R3F + drei + dxf-viewer
  three: path.resolve(__dirname, "node_modules/three"),
  // mermaid/d3-contour need d3-array v3; d3-sankey hoists a stale v1 otherwise.
  "d3-array": d3ArrayDir,
};

// ---------------------------------------------------------------------------
const SLICE_CONFIG = {
  page: {
    prefix: "viewer-page",
    outDir: "viewer-page",
    entry: "src/bundles/page/embed.tsx",
    devTitle: "Viewer page (dev)",
    prodTitle: "Viewer page",
  },
  text: {
    prefix: "viewer-text",
    outDir: "viewer-text",
    entry: "src/bundles/text/embed.tsx",
    devTitle: "Viewer text (dev)",
    prodTitle: "Viewer text",
  },
  pdf: {
    prefix: "viewer-pdf",
    outDir: "viewer-pdf",
    entry: "src/bundles/pdf/embed.tsx",
    devTitle: "Viewer PDF (dev)",
    prodTitle: "Viewer PDF",
  },
  "3d": {
    prefix: "viewer-3d",
    outDir: "viewer-3d",
    entry: "src/bundles/threed/embed.tsx",
    devTitle: "Viewer 3D (dev)",
    prodTitle: "Viewer 3D",
  },
  video: {
    prefix: "viewer-video",
    outDir: "viewer-video",
    entry: "src/bundles/video/embed.tsx",
    devTitle: "Viewer video (dev)",
    prodTitle: "Viewer video",
  },
  audio: {
    prefix: "viewer-audio",
    outDir: "viewer-audio",
    entry: "src/bundles/audio/embed.tsx",
    devTitle: "Viewer audio (dev)",
    prodTitle: "Viewer audio",
  },
  base: {
    prefix: "viewer-base",
    outDir: "viewer-base",
    entry: "src/bundles/base/embed.tsx",
    devTitle: "Viewer base (dev)",
    prodTitle: "Viewer base",
  },
};

// ---------------------------------------------------------------------------
export default (env = {}, argv = {}) => {
  const isDev = argv.mode !== "production";
  // embed mode = production output for WebView2 pmbundle (Phase 5)
  const isEmbed = !!env.embed;
  const slice = env.slice || "full";
  const sliceCfg = SLICE_CONFIG[slice] ?? null;
  const isMiniSlice = sliceCfg != null;
  const bundlePrefix = isMiniSlice ? sliceCfg.prefix : "viewer";

  const outputPath = isEmbed
    ? path.resolve(__dirname, `../../dist/bundles/${isMiniSlice ? sliceCfg.outDir : "viewer"}`)
    : path.resolve(__dirname, "dist");

  const entry = isMiniSlice
    ? path.resolve(__dirname, sliceCfg.entry)
    : path.resolve(__dirname, "src/embed.tsx");

  return {
    target: "web",

    entry,

    output: {
      path: outputPath,
      // Embed prod serves from https://pm-vw*.localhost/ — root publicPath keeps async chunks addressable.
      publicPath: isEmbed ? "/" : "auto",
      filename: `${bundlePrefix}.bundle.js`,
      chunkFilename: `${bundlePrefix}.[name].js`,
      assetModuleFilename: `${bundlePrefix}.[name][ext]`,
      clean: true,
    },

    resolve: {
      // .json required for @pm/shared/i18n/*.ts → *.json wrappers
      extensions: [".tsx", ".ts", ".jsx", ".js", ".json"],
      modules: [
        path.resolve(__dirname, "node_modules"),
        path.resolve(__dirname, "../xblox/node_modules"),
        "node_modules",
      ],
      alias: aliases,
      fallback: { crypto: false, path: false },
    },

    module: {
      // Rspack validates ESM export bindings more strictly than webpack+esbuild did.
      // Some installed node_modules (d3-scale vs d3-array version skew, maplibre deps)
      // have genuine mismatches that esbuild silently swallowed. Downgrade to a warning
      // for node_modules only so those packages still bundle (same behaviour as before).
      parser: {
        javascript: {
          exportsPresence: "warn",
        },
      },
      rules: [
        // dxf-viewer ships as fully-specified ESM — relax for CJS interop.
        {
          test: /\.m?js$/,
          include: [path.resolve(__dirname, "node_modules/dxf-viewer")],
          resolve: { fullySpecified: false },
        },
        // SWC transpilation for our source + cross-compiled packages.
        // No type-checking here (same as previous esbuild-loader setup).
        {
          test: /\.[jt]sx?$/,
          include: [
            path.resolve(__dirname, "src"),
            path.resolve(__dirname, "../shared"),
            path.resolve(__dirname, "../xblox/src"),
          ],
          loader: "builtin:swc-loader",
          options: {
            jsc: {
              parser: { syntax: "typescript", tsx: true },
              transform: {
                react: {
                  runtime: "automatic",
                  development: isDev,
                  refresh: isDev,
                },
              },
              target: "es2022",
            },
          },
        },
        // CSS — Tailwind v4 via postcss-loader (reads postcss.config.cjs).
        {
          test: /\.css$/,
          use: ["style-loader", "css-loader", "postcss-loader"],
        },
        // WASM (OpenCASCADE, pdf.js workers, …) — emit as static assets.
        {
          test: /\.wasm$/,
          type: "asset/resource",
        },
      ],
    },

    plugins: [
      new rspack.DefinePlugin({
        // Full `import.meta.env` object (for code that spreads it).
        "import.meta.env": JSON.stringify({
          ...pageEnv,
          DEV: isDev,
          PROD: !isDev,
          MODE: isDev ? "development" : "production",
          SSR: false,
        }),
        // Individual keys for tree-shaking.
        ...pageEnvDefines,
        ...xbloxFeatureDefines,
        "import.meta.env.DEV": JSON.stringify(isDev),
        "import.meta.env.PROD": JSON.stringify(!isDev),
        "import.meta.env.MODE": JSON.stringify(isDev ? "development" : "production"),
        "import.meta.env.SSR": JSON.stringify(false),
      }),

      // embed.html is the clean template (no module script tag) for both dev
      // and WebView2 embed builds. HtmlRspackPlugin injects the bundle script.
      new rspack.HtmlRspackPlugin({
        template: path.resolve(__dirname, "embed.html"),
        filename: isEmbed ? `${bundlePrefix}.html` : "index.html",
        inject: "body",
        title: isDev
          ? isMiniSlice
            ? sliceCfg.devTitle
            : "Viewer (dev)"
          : isMiniSlice
            ? sliceCfg.prodTitle
            : "Viewer",
        minify: !isDev,
      }),

      // Browser dev only: copy tabler icons into dist/ for non-devServer runs.
      // Embed/WebView2 serves icons via native RPC (settingsTablerIconSvgGet), not HTTP.
      isDev &&
        new rspack.CopyRspackPlugin({
          patterns: [
            {
              from: tablerFilledDir,
              to: "viewer-tabler-icons",
              globOptions: { ignore: ["**/*.txt"] },
            },
          ],
        }),

      // Keep R3F's nested Zustand 3 isolated from the page-editor's Zustand 5.
      new rspack.NormalModuleReplacementPlugin(/^zustand$/, (resource) => {
        const issuer = (resource.contextInfo?.issuer || resource.context || "").replace(/\\/g, "/");
        if (
          fs.existsSync(r3fZustandPath) &&
          issuer.includes("/node_modules/@react-three/fiber/")
        ) {
          resource.request = r3fZustandPath;
        }
      }),

      isDev && new ReactRefreshRspackPlugin(),
    ].filter(Boolean),

    // eval-source-map in dev for fast rebuilds + readable stack traces.
    // No maps in prod: WebView2 DevTools are disabled in retail builds.
    devtool: isDev ? "eval-source-map" : false,

    // Known noise from dependencies. They are not our code and they still compile.
    ignoreWarnings: [
      { module: /[\\/]occt-import-js[\\/]/ },
      { module: /[\\/]@radix-ui[\\/]react-(?:hover-card|popover)[\\/]/, message: /ESModulesLinkingWarning/ },
    ],

    performance: { hints: false },

    optimization: {
      // Entry stays one sync chunk; lazy viewers split via React.lazy import().
      // Embed: avoid the old viewer.shared mega-chunk (monaco+pdfjs+mermaid+r3f together).
      // Small cross-viewer dedupe may still appear; each heavy viewer loads its own deps.
      splitChunks: isDev ? false : isEmbed ? { chunks: "async" } : { chunks: "async", minChunks: 2, minSize: 8000 },
      runtimeChunk: false,
    },

    devServer: isDev
      ? {
          port: 5180,
          hot: true,
          open: "/viewer/page?theme=dark",
          allowedHosts: "all",
          client: {
            overlay: {
              errors: true,
              warnings: false,
              runtimeErrors: (error) =>
                error?.message !== "ResizeObserver loop completed with undelivered notifications."
                && error?.message !== "ResizeObserver loop limit exceeded",
            },
          },
          headers: { "Access-Control-Allow-Origin": "*" },
          // Proxy rules ported from vite.config.ts.
          // rspack-dev-server v2 requires proxy as an array.
          proxy: [
            {
              context: ["/__pm_page_dev__"],
              target: "https://tanit.polymech.info",
              changeOrigin: true,
              pathRewrite: () =>
                "/user/3bb4cfbf-318b-44d3-a9d3-35680e738421/pages/nodehub.json",
            },
            {
              context: ["/__pm_page_src_tanit__"],
              target: "https://tanit.polymech.info",
              changeOrigin: true,
              pathRewrite: (p) => {
                const encoded = p.replace(/^\/__pm_page_src_tanit__\/?/, "");
                if (!encoded) return "/";
                const src = decodeURIComponent(encoded);
                const url = new URL(src);
                if (url.protocol !== "https:" || url.hostname !== "pixlwiz.com") {
                  throw new Error(`Unsupported page src: ${src}`);
                }
                return `${url.pathname}${url.search}`;
              },
            },
            {
              context: ["/__pm_tanit_api__"],
              target: "https://tanit.polymech.info",
              changeOrigin: true,
              pathRewrite: (p) => p.replace(/^\/__pm_tanit_api__/, ""),
            },
          ],
          // Serve tabler icons from packages/tabler-icons during browser dev only.
          // WebView2 embed uses native RPC (settingsTablerIconSvgGet), not this path.
          setupMiddlewares: (middlewares, devServer) => {
            // /dev-file?path=<repo-relative-path>
            // Serves any file within the repo root so the devFileShim can load
            // real files into the viewer via ?file=relative/path in the URL.
            const repoRoot = path.resolve(__dirname, "../..");
            // Connect has .use() only — no .get() router. Parse path from req.url.
            devServer.app.use("/dev-file", (req, res, next) => {
              // After mount, req.url = "?path=..." (query only, prefix stripped).
              const qs = req.url.includes("?") ? req.url.slice(req.url.indexOf("?") + 1) : req.url;
              const raw = new URLSearchParams(qs).get("path") ?? "";
              if (!raw) { res.statusCode = 400; res.end("Missing ?path="); return; }
              const abs = path.resolve(repoRoot, raw);
              const guard = repoRoot + path.sep;
              if (!abs.startsWith(guard) && abs !== repoRoot) {
                res.statusCode = 403; res.end("Forbidden"); return;
              }
              fs.readFile(abs, (err, data) => {
                if (err) { res.statusCode = 404; res.end("Not found"); return; }
                res.setHeader("Access-Control-Allow-Origin", "*");
                res.end(data);
              });
            });

            devServer.app.use("/viewer-tabler-icons", (req, res, next) => {
              const raw = decodeURIComponent((req.url || "").replace(/^\//, ""));
              const safeName = path.basename(raw);
              const filePath = path.resolve(tablerFilledDir, safeName);
              if (!safeName.endsWith(".svg") || path.dirname(filePath) !== tablerFilledDir) {
                next();
                return;
              }
              fs.readFile(filePath, (err, data) => {
                if (err) {
                  next();
                  return;
                }
                res.setHeader("Content-Type", "image/svg+xml");
                res.end(data);
              });
            });
            return middlewares;
          },
        }
      : undefined,
  };
};
