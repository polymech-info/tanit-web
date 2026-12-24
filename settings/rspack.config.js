import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";

import { rspack } from "@rspack/core";
import { ReactRefreshRspackPlugin } from "@rspack/plugin-react-refresh";
import { RsdoctorRspackPlugin } from "@rsdoctor/rspack-plugin";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const aliases = {
  "react/jsx-runtime": require.resolve("preact/compat/jsx-runtime"),
  "react/jsx-dev-runtime": require.resolve("preact/compat/jsx-dev-runtime"),
  "preact/jsx-runtime": require.resolve("preact/jsx-runtime"),
  "preact/hooks": require.resolve("preact/hooks"),
  "react-dom/client": require.resolve("preact/compat/client"),
  "react-dom": require.resolve("preact/compat"),
  react: require.resolve("preact/compat"),
  "@radix-ui/react-select": path.resolve(
    __dirname,
    "node_modules/@radix-ui/react-select/dist/index.mjs",
  ),
  "lucide-react": path.resolve(
    __dirname,
    "node_modules/lucide-react/dist/esm/lucide-react.js",
  ),
  "@pm/viewer": path.resolve(__dirname, "../viewer-next/src"),
  "@pm/shared": path.resolve(__dirname, "../shared"),
  "@": path.resolve(__dirname, "src"),
};

const swcInclude = [
  path.resolve(__dirname, "src"),
  path.resolve(__dirname, "../shared"),
  path.resolve(__dirname, "../viewer-next/src/viewers/editor"),
];

export default (env = {}, argv = {}) => {
  const isDev = argv.mode !== "production";
  const flag = (value) => value === true || value === "true" || value === "";
  const isEmbed = flag(env.embed);
  const enableRsdoctor = flag(env.rsdoctor) || process.env.RSDOCTOR === "1";
  const bundleName = "settings.bundle.js";

  return {
    target: "web",
    entry: path.resolve(__dirname, isEmbed ? "src/embed.tsx" : "src/main.tsx"),
    output: {
      path: isEmbed
        ? path.resolve(__dirname, "../../dist/bundles/settings")
        : path.resolve(__dirname, "dist"),
      // Embed serves from https://pm-settings.localhost/ — root publicPath keeps
      // entry + async chunks addressable (viewer-next model: tiny HTML, external JS).
      publicPath: isEmbed ? "/" : "auto",
      filename: bundleName,
      chunkFilename: "settings.[name].js",
      assetModuleFilename: "settings.[name][ext]",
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
      new rspack.HtmlRspackPlugin({
        template: path.resolve(__dirname, isEmbed ? "embed.html" : "index.html"),
        filename: isEmbed ? "settings.html" : "index.html",
        inject: "body",
        title: isDev ? "Settings (dev)" : "Settings",
        minify: !isDev,
      }),
      isDev && new ReactRefreshRspackPlugin(),
      enableRsdoctor &&
        new RsdoctorRspackPlugin({
          // JSON-only so the build exits (no lingering report server).
          // Store also under dist/bundles/settings/.rsdoctor/ when mode is normal;
          // brief writes rsdoctor-brief.json next to the embed output.
          disableClientServer: true,
          output: {
            mode: "brief",
            options: {
              type: ["json"],
              jsonOptions: { fileName: "rsdoctor-brief.json" },
            },
          },
        }),
    ].filter(Boolean),
    devtool: isDev ? "eval-source-map" : false,
    performance: { hints: false },
    optimization: {
      // Tiny HTML shell + external entry; heavy tabs via React.lazy import().
      splitChunks: isDev ? false : { chunks: "async" },
      runtimeChunk: false,
    },
    devServer: isDev
      ? {
          host: "localhost",
          port: 5182,
          hot: true,
          allowedHosts: ["localhost", "127.0.0.1"],
          headers: { "Access-Control-Allow-Origin": "*" },
          static: {
            directory: path.resolve(__dirname, "../../dist/shared"),
            publicPath: "/",
          },
        }
      : undefined,
  };
};
