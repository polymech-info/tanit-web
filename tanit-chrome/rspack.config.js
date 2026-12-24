import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rspack } from "@rspack/core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outputPath = path.resolve(__dirname, "../../dist/extension/tanit-chrome");

/** Same numeric version as src/version.cpp (baked from the repo package.json). Chrome allows up to four integer parts and rejects a git suffix. */
function tanitExtensionVersion() {
  const pkg = JSON.parse(readFileSync(path.resolve(__dirname, "../../package.json"), "utf8"));
  const parts = String(pkg.version || "")
    .split(".")
    .filter((part) => /^\d+$/.test(part))
    .slice(0, 4);
  if (parts.length === 0) return "0.0.0";
  while (parts.length < 2) parts.push("0");
  return parts.join(".");
}

export default (_env = {}, argv = {}) => {
  const isDev = argv.mode !== "production";

  return {
    target: "web",
    entry: {
      background: path.resolve(__dirname, "src/background.ts"),
      domProbe: path.resolve(__dirname, "src/domProbe.ts"),
      domUse: path.resolve(__dirname, "src/domUse.ts"),
      popup: path.resolve(__dirname, "src/popup/main.tsx"),
      options: path.resolve(__dirname, "src/options/main.tsx"),
      harness: path.resolve(__dirname, "src/harness.ts"),
      pagePicker: path.resolve(__dirname, "src/pagePicker.ts"),
      agentControl: path.resolve(__dirname, "src/agentControl.ts"),
    },
    output: {
      path: outputPath,
      filename: "[name].js",
      chunkFilename: "[name].chunk.js",
      publicPath: "",
      // Preserve C++ native host + installer manifest co-located with the extension.
      clean: {
        keep: /tanit-chrome-host(\.exe)?$|com\.polymech\.tanit\.chrome\.json$|side-panel\.html$|chat\.bundle\.js$|chat\.[^/\\]+\.js$/,
      },
    },
    resolve: {
      extensions: [".tsx", ".ts", ".jsx", ".js", ".json"],
      modules: [path.resolve(__dirname, "node_modules"), "node_modules"],
      alias: {
        "@pm/shared": path.resolve(__dirname, "../shared"),
        "@": path.resolve(__dirname, "src"),
      },
      conditionNames: ["import", "module", "browser", "default"],
    },
    module: {
      rules: [
        {
          test: /\.[jt]sx?$/,
          include: [
            path.resolve(__dirname, "src"),
            path.resolve(__dirname, "../shared/inspect"),
            path.resolve(__dirname, "../shared/inspect/pageModel"),
          ],
          loader: "builtin:swc-loader",
          options: {
            jsc: {
              parser: { syntax: "typescript", tsx: true },
              transform: {
                react: {
                  runtime: "automatic",
                  development: isDev,
                  refresh: false,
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
      new rspack.CopyRspackPlugin({
        patterns: [
          {
            from: path.resolve(__dirname, "manifest.json"),
            to: "manifest.json",
            transform(content) {
              const manifest = JSON.parse(content.toString("utf8"));
              manifest.version = tanitExtensionVersion();
              return `${JSON.stringify(manifest, null, 2)}\n`;
            },
          },
          {
            from: path.resolve(__dirname, "native/register-native-host.bat"),
            to: "register-native-host.bat",
          },
          {
            from: path.resolve(__dirname, "native/CHROME-SETUP.txt"),
            to: "CHROME-SETUP.txt",
          },
          {
            from: path.resolve(__dirname, "branding/icon-16.png"),
            to: "icons/icon-16.png",
          },
          {
            from: path.resolve(__dirname, "branding/icon-32.png"),
            to: "icons/icon-32.png",
          },
          {
            from: path.resolve(__dirname, "branding/icon-48.png"),
            to: "icons/icon-48.png",
          },
          {
            from: path.resolve(__dirname, "branding/icon-128.png"),
            to: "icons/icon-128.png",
          },
        ],
      }),
      new rspack.HtmlRspackPlugin({
        template: path.resolve(__dirname, "popup.html"),
        filename: "popup.html",
        chunks: ["popup"],
        inject: "body",
        minify: !isDev,
      }),
      new rspack.HtmlRspackPlugin({
        template: path.resolve(__dirname, "options.html"),
        filename: "options.html",
        chunks: ["options"],
        inject: "body",
        minify: !isDev,
      }),
      new rspack.HtmlRspackPlugin({
        template: path.resolve(__dirname, "harness.html"),
        filename: "harness.html",
        chunks: ["harness"],
        inject: "body",
        minify: !isDev,
      }),
    ],
    devtool: isDev ? "inline-source-map" : "source-map",
    optimization: {
      splitChunks: false,
      runtimeChunk: false,
    },
    performance: { hints: false },
  };
};
