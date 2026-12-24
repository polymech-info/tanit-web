import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import { rspack } from "@rspack/core";
import { ReactRefreshRspackPlugin } from "@rspack/plugin-react-refresh";
import { RsdoctorRspackPlugin } from "@rsdoctor/rspack-plugin";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

function resolveViewerD3ArrayDir() {
  const root = path.resolve(__dirname, "../viewer-next/node_modules");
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

const viewerD3ArrayDir = resolveViewerD3ArrayDir();

// ---------------------------------------------------------------------------
// Env + feature flags (read from .env / .env.production like webpack did)
// ---------------------------------------------------------------------------
function readEnvFile(file) {
  try {
    return Object.fromEntries(
      fs
        .readFileSync(file, "utf8")
        .split(/\r?\n/)
        .map((line) => line.replace(/\s+#.*$/, "").trim())
        .filter((line) => line && !line.startsWith("#") && line.includes("="))
        .map((line) => {
          const index = line.indexOf("=");
          return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
        }),
    );
  } catch {
    return {};
  }
}

function envFlag(env, name, defaultValue = true) {
  const raw = env[name];
  if (raw == null || String(raw).trim() === "") return defaultValue;
  return !["0", "false", "off", "no"].includes(String(raw).trim().toLowerCase());
}

function xbloxFeatureDefines(env) {
  const panel = (name) => JSON.stringify(envFlag(env, `VITE_XBLOX_PANEL_${name}`));
  const action = (name) => JSON.stringify(envFlag(env, `VITE_XBLOX_ACTION_${name}`));
  return {
    __XBLOX_PANEL_COMMAND_STRIP__: panel("COMMAND_STRIP"),
    __XBLOX_PANEL_DEBUG__: panel("DEBUG"),
    __XBLOX_PANEL_PALETTE__: panel("PALETTE"),
    __XBLOX_PANEL_PROPERTIES__: panel("PROPERTIES"),
    __XBLOX_PANEL_RUN_LOG__: panel("RUN_LOG"),
    __XBLOX_PANEL_HELP__: panel("HELP"),
    __XBLOX_PANEL_MERMAID__: panel("MERMAID"),
    __XBLOX_PANEL_WIRING__: panel("WIRING"),
    __XBLOX_ACTION_SAVE__: action("SAVE"),
    __XBLOX_ACTION_RUN__: action("RUN"),
    __XBLOX_ACTION_RUN_CHAIN__: action("RUN_CHAIN"),
    __XBLOX_ACTION_STOP__: action("STOP"),
    __XBLOX_ACTION_CLEAR_RUN_STATE__: action("CLEAR_RUN_STATE"),
    __XBLOX_ACTION_LOOP__: action("LOOP"),
    __XBLOX_ACTION_UNDO_REDO__: action("UNDO_REDO"),
    __XBLOX_ACTION_CLIPBOARD__: action("CLIPBOARD"),
    __XBLOX_ACTION_DELETE__: action("DELETE"),
    __XBLOX_ACTION_MOVE__: action("MOVE"),
    __XBLOX_ACTION_NAVIGATE__: action("NAVIGATE"),
    __XBLOX_ACTION_SEARCH__: action("SEARCH"),
    __XBLOX_ACTION_THEME__: action("THEME"),
    __XBLOX_ACTION_MERMAID_FULLSCREEN__: action("MERMAID_FULLSCREEN"),
    __XBLOX_ACTION_PROPERTIES_DIALOG__: action("PROPERTIES_DIALOG"),
  };
}

function viteEnvFrom(env) {
  return Object.fromEntries(
    Object.entries(env)
      .filter(([k]) => k.startsWith("VITE_"))
      .map(([k, v]) => [k, String(v)]),
  );
}

function buildImportMetaEnv({ featureEnv, isDev, isWidget, isEmbed }) {
  const viteEnv = viteEnvFrom(featureEnv);
  return {
    ...viteEnv,
    DEV: isDev,
    PROD: !isDev,
    MODE: isDev ? "development" : "production",
    SSR: false,
    VITE_XBLOX_RUNTIME:
      viteEnv.VITE_XBLOX_RUNTIME
      ?? (isWidget ? "web" : isEmbed || !isDev ? "native-webview" : "web"),
    VITE_XBLOX_REST_BASE_URL: viteEnv.VITE_XBLOX_REST_BASE_URL ?? "",
  };
}

function importMetaEnvDefines(importMetaEnv) {
  return Object.fromEntries(
    Object.entries(importMetaEnv).map(([k, v]) => [`import.meta.env.${k}`, JSON.stringify(v)]),
  );
}

const widgetFeatureDefines = {
  __XBLOX_PANEL_COMMAND_STRIP__: JSON.stringify(false),
  __XBLOX_PANEL_DEBUG__: JSON.stringify(false),
  __XBLOX_PANEL_PALETTE__: JSON.stringify(true),
  __XBLOX_PANEL_PROPERTIES__: JSON.stringify(true),
  __XBLOX_PANEL_RUN_LOG__: JSON.stringify(false),
  __XBLOX_PANEL_HELP__: JSON.stringify(false),
  __XBLOX_PANEL_MERMAID__: JSON.stringify(false),
  __XBLOX_PANEL_WIRING__: JSON.stringify(false),
  __XBLOX_ACTION_SAVE__: JSON.stringify(false),
  __XBLOX_ACTION_RUN__: JSON.stringify(false),
  __XBLOX_ACTION_RUN_CHAIN__: JSON.stringify(false),
  __XBLOX_ACTION_STOP__: JSON.stringify(false),
  __XBLOX_ACTION_CLEAR_RUN_STATE__: JSON.stringify(false),
  __XBLOX_ACTION_LOOP__: JSON.stringify(false),
  __XBLOX_ACTION_UNDO_REDO__: JSON.stringify(false),
  __XBLOX_ACTION_CLIPBOARD__: JSON.stringify(false),
  __XBLOX_ACTION_DELETE__: JSON.stringify(false),
  __XBLOX_ACTION_MOVE__: JSON.stringify(false),
  __XBLOX_ACTION_NAVIGATE__: JSON.stringify(true),
  __XBLOX_ACTION_SEARCH__: JSON.stringify(true),
  __XBLOX_ACTION_THEME__: JSON.stringify(false),
  __XBLOX_ACTION_MERMAID_FULLSCREEN__: JSON.stringify(false),
  __XBLOX_ACTION_PROPERTIES_DIALOG__: JSON.stringify(true),
};

// ---------------------------------------------------------------------------
// Aliases — Preact compat + cross-app paths (mirrors old webpack/vite configs)
// ---------------------------------------------------------------------------
const aliases = {
  "react/jsx-runtime": require.resolve("preact/compat/jsx-runtime"),
  "react/jsx-dev-runtime": require.resolve("preact/compat/jsx-dev-runtime"),
  "preact/jsx-runtime": require.resolve("preact/jsx-runtime"),
  "preact/hooks": require.resolve("preact/hooks"),
  "react-dom/client": require.resolve("preact/compat/client"),
  "react-dom": require.resolve("preact/compat"),
  react: require.resolve("preact/compat"),
  "@radix-ui/react-select": path.resolve(__dirname, "node_modules/@radix-ui/react-select/dist/index.mjs"),
  "@radix-ui/react-dialog": path.resolve(__dirname, "node_modules/@radix-ui/react-dialog/dist/index.mjs"),
  "@radix-ui/react-dismissable-layer": path.resolve(__dirname, "node_modules/@radix-ui/react-dismissable-layer/dist/index.mjs"),
  "lucide-react": path.resolve(__dirname, "node_modules/lucide-react/dist/esm/lucide-react.js"),
  "@/viewers": path.resolve(__dirname, "../viewer-next/src/viewers"),
  "@/bridge": path.resolve(__dirname, "../viewer-next/src/bridge"),
  "@pm/viewer": path.resolve(__dirname, "../viewer-next/src"),
  "@pm/shared": path.resolve(__dirname, "../shared"),
  "@": path.resolve(__dirname, "src"),
  // mermaid/d3-contour need d3-array v3; d3-sankey hoists a stale v1 at viewer-next root.
  "d3-array": viewerD3ArrayDir,
};

const swcInclude = [
  path.resolve(__dirname, "src"),
  path.resolve(__dirname, "../shared"),
  path.resolve(__dirname, "../viewer-next/src/viewers/editor"),
  path.resolve(__dirname, "../viewer-next/src/viewers/markdown"),
  path.resolve(__dirname, "../viewer-next/src/bridge"),
];

// ---------------------------------------------------------------------------
// Inline startup script into xblox.html for the WebView2 pmbundle embed build.
// ---------------------------------------------------------------------------
class InlineEntryChunkPlugin {
  constructor({ htmlFile, jsFile }) {
    this.htmlFile = htmlFile;
    this.jsFile = jsFile;
  }

  apply(compiler) {
    compiler.hooks.emit.tapAsync("InlineEntryChunkPlugin", (compilation, callback) => {
      try {
        const htmlAsset = compilation.assets[this.htmlFile];
        const jsAsset = compilation.assets[this.jsFile];
        if (!htmlAsset || !jsAsset) {
          callback();
          return;
        }

        const html = typeof htmlAsset.source === "function" ? htmlAsset.source() : String(htmlAsset);
        const js = typeof jsAsset.source === "function" ? jsAsset.source() : String(jsAsset);
        const safeJs = js.replace(/<\/script>/gi, "<\\/script>");
        const pattern = new RegExp(
          `<script\\b[^>]*\\bsrc=["']${this.jsFile.replace(".", "\\.")}["'][^>]*>\\s*<\\/script>`,
          "i",
        );
        const inlined = html.replace(pattern, () => `<script>${safeJs}</script>`);

        compilation.assets[this.htmlFile] = {
          source: () => inlined,
          size: () => Buffer.byteLength(inlined, "utf8"),
        };
        // JS is inlined into xblox.html; drop the duplicate entry chunk only.
        // Keep worker/asset chunks (Monaco, etc.) — they are loaded at runtime.
        delete compilation.assets[this.jsFile];
        callback();
      } catch (e) {
        callback(e);
      }
    });
  }
}

// ---------------------------------------------------------------------------
export default (env = {}, argv = {}) => {
  const isDev = argv.mode !== "production";
  const flag = (value) => value === true || value === "true" || value === "";
  const isEmbed = flag(env.embed);
  const isWidget = flag(env.widget);
  const enableRsdoctor = flag(env.rsdoctor) || process.env.RSDOCTOR === "1";

  const envFile = readEnvFile(path.resolve(__dirname, isDev ? ".env" : ".env.production"));
  const featureEnv = { ...envFile, ...process.env };

  const outputPath = isEmbed
    ? path.resolve(__dirname, "../../dist/bundles/xblox")
    : isWidget
      ? path.resolve(__dirname, "dist/widget")
      : path.resolve(__dirname, "dist");

  const entry = isWidget
    ? path.resolve(__dirname, "src/widget.tsx")
    : isEmbed
      ? path.resolve(__dirname, "src/embed.tsx")
      : path.resolve(__dirname, "src/main.tsx");

  const htmlTemplate = isEmbed
    ? path.resolve(__dirname, "embed.html")
    : path.resolve(__dirname, "index.html");

  const bundleName = isWidget ? "xblox-widget.js" : "xblox.bundle.js";
  const htmlFilename = isEmbed ? "xblox.html" : "index.html";
  const importMetaEnv = buildImportMetaEnv({ featureEnv, isDev, isWidget, isEmbed });

  return {
    target: "web",
    entry,
    // Embed: inline only the entry (InlineEntryChunkPlugin). Heavy panels
    // (Monaco edcore, Mermaid, wiring, help) stay as sibling async chunks —
    // same WebView2 / pmbundle contract as viewer-next.
    experiments: isWidget ? { outputModule: true } : undefined,
    output: {
      path: outputPath,
      publicPath: isEmbed ? "" : "auto",
      filename: bundleName,
      chunkFilename: isWidget ? "xblox-widget.[name].js" : "xblox.[name].js",
      assetModuleFilename: isWidget ? "xblox-widget[ext]" : "xblox.[name][ext]",
      library: isWidget ? { type: "module" } : undefined,
      clean: true,
    },

    resolve: {
      extensions: [".tsx", ".ts", ".jsx", ".js", ".json"],
      modules: [
        path.resolve(__dirname, "node_modules"),
        path.resolve(__dirname, "../viewer-next/node_modules"),
        "node_modules",
      ],
      alias: aliases,
      conditionNames: ["import", "module", "browser", "default"],
    },

    module: {
      parser: {
        javascript: {
          exportsPresence: "warn",
        },
      },
      rules: [
        {
          test: /\.[jt]sx?$/,
          include: swcInclude,
          loader: "builtin:swc-loader",
          options: {
            jsc: {
              parser: { syntax: "typescript", tsx: true },
              transform: {
                react: {
                  runtime: "automatic",
                  importSource: "preact",
                  development: isDev,
                  refresh: isDev && !isWidget,
                },
              },
              target: "es2022",
            },
          },
        },
        {
          test: /\.css$/i,
          use: ["style-loader", "css-loader", "postcss-loader"],
        },
        {
          test: /palette\.json$/,
          include: [path.resolve(__dirname, "src")],
          loader: path.resolve(__dirname, "loaders/palette-json-loader.cjs"),
          type: "javascript/auto",
        },
      ],
    },

    plugins: [
      new rspack.DefinePlugin({
        "import.meta.env": JSON.stringify(importMetaEnv),
        ...importMetaEnvDefines(importMetaEnv),
        ...(!isWidget ? xbloxFeatureDefines(featureEnv) : widgetFeatureDefines),
      }),

      !isWidget &&
        new rspack.HtmlRspackPlugin({
          template: htmlTemplate,
          filename: htmlFilename,
          inject: "body",
          title: isDev ? "XBlox (dev)" : "XBlox",
          minify: !isDev,
        }),

      isDev && !isWidget && new ReactRefreshRspackPlugin(),
      isEmbed && new InlineEntryChunkPlugin({ htmlFile: "xblox.html", jsFile: "xblox.bundle.js" }),

      // Bundle visualizer: `npm run analyze` / `npm run analyze:embed`.
      enableRsdoctor &&
        new RsdoctorRspackPlugin({
          disableClientServer: false,
        }),

      new rspack.NormalModuleReplacementPlugin(
        /^virtual:xblox-palette$/,
        path.resolve(__dirname, "src/palette.json"),
      ),

      // XBlox help/preview Markdown opts out of math. Prevent the shared
      // renderer's lazy KaTeX CSS edge from emitting every KaTeX font format.
      isEmbed && new rspack.NormalModuleReplacementPlugin(
        /^katex\/dist\/katex\.min\.css$/,
        path.resolve(__dirname, "src/styles/no-katex.css"),
      ),
    ].filter(Boolean),

    devtool: isDev ? "eval-source-map" : false,
    performance: { hints: false },

    optimization: {
      // Dev/widget: no split. Embed/prod: async-only; cacheGroups collapse
      // Monaco edcore + Mermaid/cytoscape so they are not copied per lazy edge.
      splitChunks: isDev || isWidget
        ? false
        : {
            chunks: "async",
            minSize: 20_000,
            cacheGroups: {
              monaco: {
                test: /[\\/]node_modules[\\/]monaco-editor[\\/]/,
                name: "monaco-vendor",
                priority: 40,
                reuseExistingChunk: true,
              },
              mermaid: {
                test: /[\\/]node_modules[\\/](mermaid|@mermaid-js|cytoscape|cose-base|layout-base)[\\/]/,
                name: "mermaid-vendor",
                priority: 30,
                reuseExistingChunk: true,
              },
            },
          },
      runtimeChunk: false,
      mergeDuplicateChunks: true,
    },

    devServer:
      isDev && !isWidget
        ? {
            host: "127.0.0.1",
            port: isEmbed ? 5195 : 5193,
            hot: true,
            client: {
              overlay: {
                runtimeErrors: (error) => {
                  const text = [error?.message, error?.name, String(error)].filter(Boolean).join(" ");
                  return !/ResizeObserver loop/i.test(text);
                },
              },
            },
            allowedHosts: ["localhost", "127.0.0.1"],
            static: isEmbed
              ? { directory: path.resolve(__dirname, "../../dist/shared") }
              : undefined,
            headers: { "Access-Control-Allow-Origin": "*" },
          }
        : undefined,
  };
};
