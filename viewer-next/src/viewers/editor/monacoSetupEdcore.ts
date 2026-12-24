// Slim Monaco for VariableBuilder / expression editors.
//
// Full `monaco-editor` pulls typescript/json/css/html language services plus
// every basic-language contribution, and monacoSetup.ts emits ts.worker
// (~6+ MB, often duplicated). VariableBuilder only needs the editor core,
// Monarch tokenization, and suggest — so load edcore + editor.worker only.

import "monaco-editor/min/vs/editor/editor.main.css";
import * as monaco from "monaco-editor/esm/vs/editor/edcore.main.js";
import { loader } from "@monaco-editor/react";

if (typeof window !== "undefined") {
  (self as unknown as { MonacoEnvironment?: unknown }).MonacoEnvironment = {
    getWorker(): Worker {
      return new Worker(new URL("monaco-editor/esm/vs/editor/editor.worker.js", import.meta.url));
    },
  };
  loader.config({ monaco });
}

export { monaco };
