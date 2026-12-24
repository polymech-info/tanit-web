import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { rspack } from "@rspack/core";
import { ReactRefreshRspackPlugin } from "@rspack/plugin-react-refresh";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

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
  const isDev = argv.mode !== "production";
  const isEmbed = Boolean(env.embed);
  const bundleName = "search.bundle.js";
  const htmlFile = isEmbed ? "search.html" : "index.html";
  const importMetaEnv = {
    DEV: isDev,
    PROD: !isDev,
    MODE: isDev ? "development" : "production",
    SSR: false,
  };

  return {
    target: "web",
    entry: path.resolve(__dirname, isEmbed ? "src/embed.tsx" : "src/main.tsx"),
    output: {
      path: isEmbed
        ? path.resolve(__dirname, "../../dist/bundles/search")
        : path.resolve(__dirname, "dist"),
      filename: bundleName,
      chunkFilename: "search.[name].js",
      publicPath: "",
      clean: true,
    },
    resolve: {
      extensions: [".tsx", ".ts", ".jsx", ".js", ".json"],
      modules: [
        path.resolve(__dirname, "node_modules"),
        path.resolve(__dirname, "../viewer-next/node_modules"),
        "node_modules",
      ],
      alias: {
        "react/jsx-runtime": require.resolve("preact/compat/jsx-runtime"),
        "react/jsx-dev-runtime": require.resolve("preact/compat/jsx-dev-runtime"),
        "preact/jsx-runtime": require.resolve("preact/jsx-runtime"),
        "preact/hooks": require.resolve("preact/hooks"),
        "react-dom/client": require.resolve("preact/compat/client"),
        "react-dom": require.resolve("preact/compat"),
        react: require.resolve("preact/compat"),
        "@/viewers": path.resolve(__dirname, "../viewer-next/src/viewers"),
        "@/bridge": path.resolve(__dirname, "../viewer-next/src/bridge"),
        "@pm/viewer": path.resolve(__dirname, "../viewer-next/src"),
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
            path.resolve(__dirname, "../shared"),
            path.resolve(__dirname, "../viewer-next/src/viewers/editor"),
            path.resolve(__dirname, "../viewer-next/src/viewers/markdown"),
            path.resolve(__dirname, "../viewer-next/src/bridge"),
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
        template: path.resolve(__dirname, isEmbed ? "embed.html" : "index.html"),
        filename: htmlFile,
        inject: "body",
        minify: !isDev,
      }),
      isDev && new ReactRefreshRspackPlugin(),
      isEmbed && !isDev && new InlineEntryChunkPlugin({ htmlFile, jsFile: bundleName }),
    ].filter(Boolean),
    devtool: isDev ? "eval-source-map" : isEmbed ? "inline-source-map" : "source-map",
    optimization: {
      splitChunks: isEmbed ? false : undefined,
      runtimeChunk: false,
    },
    performance: { hints: false },
    devServer: isDev
      ? {
          host: "127.0.0.1",
          port: 5185,
          hot: true,
          allowedHosts: ["localhost", "127.0.0.1"],
          headers: { "Access-Control-Allow-Origin": "*" },
          historyApiFallback: true,
        }
      : undefined,
  };
};
