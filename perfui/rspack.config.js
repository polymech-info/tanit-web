import path from "node:path";
import { fileURLToPath } from "node:url";
import { rspack } from "@rspack/core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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
  const bundleName = "perfui.bundle.js";
  const htmlFile = isEmbed ? "perfui.html" : "index.html";

  return {
    target: "web",
    entry: path.resolve(__dirname, "src/main.tsx"),
    output: {
      path: isEmbed
        ? path.resolve(__dirname, "../../dist/bundles/perfui")
        : path.resolve(__dirname, "dist"),
      filename: bundleName,
      publicPath: "",
      clean: true,
    },
    resolve: {
      extensions: [".tsx", ".ts", ".jsx", ".js"],
      alias: {
        "react/jsx-runtime": "preact/jsx-runtime",
        "react/jsx-dev-runtime": "preact/jsx-dev-runtime",
        react: "preact/compat",
        "react-dom": "preact/compat",
        "@shared": path.resolve(__dirname, "../shared"),
      },
    },
    module: {
      rules: [
        {
          test: /\.[jt]sx?$/,
          loader: "builtin:swc-loader",
          options: {
            jsc: {
              parser: { syntax: "typescript", tsx: true },
              transform: {
                react: { runtime: "automatic", importSource: "preact" },
              },
              target: "es2022",
            },
          },
        },
        {
          test: /\.css$/,
          type: "css",
        },
      ],
    },
    plugins: [
      new rspack.HtmlRspackPlugin({
        template: path.resolve(__dirname, "embed.html"),
        filename: htmlFile,
        scriptLoading: "blocking",
        inject: "body",
      }),
      ...(isEmbed ? [new InlineEntryChunkPlugin({ htmlFile, jsFile: bundleName })] : []),
    ],
    devServer: {
      port: 5199,
      hot: true,
      historyApiFallback: true,
    },
    optimization: { minimize: !isDev },
    performance: { hints: false },
  };
};
