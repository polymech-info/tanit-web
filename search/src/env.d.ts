declare global {
  interface ImportMetaEnv {
    readonly DEV: boolean;
    readonly PROD: boolean;
    readonly MODE: string;
    readonly SSR: boolean;
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }

  interface Window {
    pmChat?: Record<string, unknown>;
    APP_FEATURES?: Record<string, boolean>;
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
