declare global {
  interface ImportMetaEnv {
    readonly BASE_URL: string;
    readonly DEV: boolean;
    readonly PROD: boolean;
    readonly MODE: string;
    readonly SSR: boolean;
    /** Agent-flow Chat/Log tabs — `1` in `.env` / `.env.local` (default off). */
    readonly VITE_HAS_AGENTFLOW?: string;
    /** Session Report tab — `1` in `.env` / `.env.local` (default off). */
    readonly VITE_HAS_SESSION_REPORT?: string;
    readonly VITE_TEST_STRIP?: string;
    /** `dev` (rspack dev), `webview` (in-app embed), `chrome` (extension), or `web` (HTTP / pm-pics). */
    readonly VITE_CHAT_HOST?: "dev" | "webview" | "chrome" | "web";
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }

  interface Window {
    pmChat?: Record<string, unknown>;
    chrome?: {
      webview?: {
        postMessage?: (message: string) => void;
        addEventListener?: (type: string, listener: EventListener) => void;
        removeEventListener?: (type: string, listener: EventListener) => void;
      };
    };
  }
}

export {};
