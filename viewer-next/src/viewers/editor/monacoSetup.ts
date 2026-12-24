// Bundle Monaco locally — no CDN.
//
// `@monaco-editor/react` defaults to loading the AMD build from jsdelivr
// (`cdn.jsdelivr.net/npm/monaco-editor/min/vs/loader.js`). That breaks two ways
// in the WebView2 bundle model: it requires network access (the bundle is meant
// to be self-contained and offline), and it violates the bundle CSP
// (`script-src 'self' 'nonce-…'` — a remote script has no nonce).
//
// Instead we import Monaco from its ESM source so webpack bundles it into the
// app and emits the language workers as same-origin assets (allowed by
// `worker-src 'self'`). Handing the instance to `loader.config({ monaco })`
// makes the React wrapper use it directly, with no network fetch.
//
// Imported for side effects from MonacoTextEditor, so every Monaco surface
// (viewer editor, settings, xblox, home) picks it up before the editor mounts.
import * as monaco from "monaco-editor";
import { loader } from "@monaco-editor/react";

if (typeof window !== "undefined") {
  // Workers are emitted by webpack as separate same-origin files (packed into
  // the .pmbundle, served from the bundle origin). `new Worker(new URL(...,
  // import.meta.url))` is webpack 5's native worker syntax — no extra plugin.
  (self as unknown as { MonacoEnvironment?: unknown }).MonacoEnvironment = {
    getWorker(_workerId: string, label: string): Worker {
      switch (label) {
        case "json":
          return new Worker(new URL("monaco-editor/esm/vs/language/json/json.worker.js", import.meta.url));
        case "css":
        case "scss":
        case "less":
          return new Worker(new URL("monaco-editor/esm/vs/language/css/css.worker.js", import.meta.url));
        case "html":
        case "handlebars":
        case "razor":
          return new Worker(new URL("monaco-editor/esm/vs/language/html/html.worker.js", import.meta.url));
        case "typescript":
        case "javascript":
          return new Worker(new URL("monaco-editor/esm/vs/language/typescript/ts.worker.js", import.meta.url));
        default:
          return new Worker(new URL("monaco-editor/esm/vs/editor/editor.worker.js", import.meta.url));
      }
    },
  };

  loader.config({ monaco });
}
