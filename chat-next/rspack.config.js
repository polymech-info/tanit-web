import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { rspack } from "@rspack/core";
import { ReactRefreshRspackPlugin } from "@rspack/plugin-react-refresh";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

function readEnvFile(name) {
  try {
    return Object.fromEntries(
      fs.readFileSync(path.resolve(__dirname, name), "utf8")
        .split(/\r?\n/)
        .map((line) => line.replace(/\s+#.*$/, "").trim())
        .filter((line) => line && !line.startsWith("#") && line.includes("="))
        .map((line) => {
          const index = line.indexOf("=");
          let value = line.slice(index + 1).trim();
          if (
            (value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))
          ) {
            value = value.slice(1, -1);
          }
          return [line.slice(0, index).trim(), value];
        }),
    );
  } catch {
    return {};
  }
}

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

        const html = String(htmlAsset.source());
        const js = String(jsAsset.source()).replace(/<\/script>/gi, "<\\/script>");
        const escapedFile = this.jsFile.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const script = new RegExp(
          `<script\\b[^>]*\\bsrc=["'][^"']*${escapedFile}["'][^>]*>\\s*<\\/script>`,
          "i",
        );
        const inlined = html.replace(script, () => `<script>${js}</script>`);
        compilation.assets[this.htmlFile] = {
          source: () => inlined,
          size: () => Buffer.byteLength(inlined, "utf8"),
        };
        callback();
      } catch (error) {
        callback(error);
      }
    });
  }
}

export default (env = {}, argv = {}) => {
  const isChrome = Boolean(env.chrome);
  const isWeb = Boolean(env.web) && !isChrome;
  const isDev = argv.mode !== "production" && !isChrome && !isWeb;
  const isEmbed = Boolean(env.embed) && !isChrome && !isWeb;
  const bundleName = "chat.bundle.js";
  const htmlFile = isChrome ? "side-panel.html" : isEmbed ? "chat.html" : "index.html";
  const mode = isDev ? "development" : "production";
  const fileEnv = {
    ...readEnvFile(".env"),
    ...readEnvFile(".env.local"),
    ...readEnvFile(`.env.${mode}`),
    ...readEnvFile(`.env.${mode}.local`),
  };
  const viteEnv = Object.fromEntries(
    Object.entries({ ...fileEnv, ...process.env })
      .filter(([key]) => key.startsWith("VITE_"))
      .map(([key, value]) => [key, String(value)]),
  );
  const agentFlowRaw = String(viteEnv.VITE_HAS_AGENTFLOW ?? "").trim().toLowerCase();
  const agentFlow = agentFlowRaw === "1" || agentFlowRaw === "true";
  const sessionReportRaw = String(viteEnv.VITE_HAS_SESSION_REPORT ?? "").trim().toLowerCase();
  const sessionReport = sessionReportRaw === "1" || sessionReportRaw === "true";
  const agentFlowTranscriptPaneOff = path.resolve(
    __dirname,
    "src/pm-chat/agentFlowTranscriptPane.off.tsx",
  );
  const sessionReportPaneOff = path.resolve(
    __dirname,
    "src/pm-chat/sessionReportPane.off.tsx",
  );
  const importMetaEnv = {
    ...viteEnv,
    BASE_URL: isChrome ? "" : "/",
    DEV: isDev,
    PROD: !isDev,
    MODE: mode,
    SSR: false,
    // chrome / webview / dev stay as today; `web` is for host apps (pm-pics) that
    // compile chat-next source with VITE_CHAT_HOST=web and registerWebChatTransport.
    VITE_CHAT_HOST: isChrome ? "chrome" : isEmbed ? "webview" : isWeb ? "web" : "dev",
    VITE_HAS_AGENTFLOW: agentFlow ? "1" : "",
    VITE_HAS_SESSION_REPORT: sessionReport ? "1" : "",
  };

  const publicDir = path.resolve(__dirname, "public");
  const hasPublicAssets = (() => {
    if (!fs.existsSync(publicDir)) return false;
    const walk = (dir) => {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isFile()) return true;
        if (walk(full)) return true;
      }
      return false;
    };
    return walk(publicDir);
  })();

  return {
    target: "web",
    entry: path.resolve(__dirname, isEmbed ? "src/embed.tsx" : "src/main.tsx"),
    output: {
      path: isChrome
        ? path.resolve(__dirname, "../../dist/extension/tanit-chrome")
        : isEmbed
          ? path.resolve(__dirname, "../../dist/bundles/chat")
          : isWeb
            ? path.resolve(__dirname, "dist-guest")
            : path.resolve(__dirname, "dist"),
      filename: bundleName,
      chunkFilename: "chat.[name].js",
      // Embed prod serves from https://pm-chat.localhost/ — root publicPath keeps async chunks addressable.
      // Chrome extension pages need a root publicPath too. An empty one makes the
      // composer chunk (chat.<id>.js) load as a file URL and fail with ERR_FILE_NOT_FOUND.
      publicPath: isChrome || isEmbed || isDev || isWeb ? "/" : "",
      // Chrome writes into the extension folder the tanit-chrome build already owns.
      clean: !isChrome,
    },
    lazyCompilation: false,
    resolve: {
      extensions: [".tsx", ".ts", ".jsx", ".js", ".json"],
      modules: [path.resolve(__dirname, "node_modules"), "node_modules"],
      alias: {
        "react/jsx-runtime": require.resolve("preact/compat/jsx-runtime"),
        "react/jsx-dev-runtime": require.resolve("preact/compat/jsx-dev-runtime"),
        "preact/jsx-runtime": require.resolve("preact/jsx-runtime"),
        "preact/hooks": require.resolve("preact/hooks"),
        "react-dom/client": require.resolve("preact/compat/client"),
        "react-dom": require.resolve("preact/compat"),
        react: require.resolve("preact/compat"),
        "@pm/shared": path.resolve(__dirname, "../shared"),
        "@/lib": path.resolve(__dirname, "../shared/lib"),
        "@/components/ui": path.resolve(__dirname, "../shared/components/ui"),
        "@/hooks": path.resolve(__dirname, "../shared/hooks"),
        "@": path.resolve(__dirname, "src"),
        "@session-report-lib": path.resolve(__dirname, "../../scripts/_session-report-lib.mjs"),
      },
      conditionNames: ["import", "module", "browser", "default"],
    },
    module: {
      rules: [
        {
          test: /\.m?[jt]sx?$/,
          include: [
            path.resolve(__dirname, "src"),
            path.resolve(__dirname, "../shared"),
            path.resolve(__dirname, "../../scripts/_session-report-lib.mjs"),
          ],
          loader: "builtin:swc-loader",
          options: {
            jsc: {
              parser: { syntax: "typescript", tsx: true },
              transform: {
                react: {
                  runtime: "automatic",
                  importSource: "preact",
                  development: isDev,
                  refresh: isDev,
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
      ],
    },
    plugins: [
      !agentFlow
        && new rspack.NormalModuleReplacementPlugin(
          /[\\/]agentFlowTranscriptPane\.tsx$/,
          agentFlowTranscriptPaneOff,
        ),
      !sessionReport
        && new rspack.NormalModuleReplacementPlugin(
          /[\\/]sessionReportPane\.tsx$/,
          sessionReportPaneOff,
        ),
      new rspack.DefinePlugin({
        "import.meta.env": JSON.stringify(importMetaEnv),
        ...Object.fromEntries(
          Object.entries(importMetaEnv).map(([key, value]) => [
            `import.meta.env.${key}`,
            JSON.stringify(value),
          ]),
        ),
      }),
      new rspack.HtmlRspackPlugin({
        template: path.resolve(
          __dirname,
          isChrome ? "chrome.html" : isEmbed ? "embed.html" : "index.html",
        ),
        filename: htmlFile,
        inject: "body",
        minify: !isDev,
      }),
      hasPublicAssets
        && new rspack.CopyRspackPlugin({
          patterns: [{ from: publicDir, to: "." }],
        }),
      isDev && !isChrome && new ReactRefreshRspackPlugin(),
    ].filter(Boolean),
    devtool: isChrome ? false : isDev ? "eval-source-map" : isEmbed ? false : "source-map",
    optimization: {
      splitChunks: isChrome ? false : isEmbed ? { chunks: "async" } : undefined,
      runtimeChunk: false,
    },
    performance: { hints: false },
    devServer: isDev && !isChrome
      ? {
          host: "127.0.0.1",
          port: 5188,
          hot: true,
          allowedHosts: ["localhost", "127.0.0.1"],
          headers: { "Access-Control-Allow-Origin": "*" },
          historyApiFallback: true,
        }
      : undefined,
  };
};
