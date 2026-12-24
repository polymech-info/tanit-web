declare global {
  interface Window {
    pmChat?: Record<string, unknown>;
    APP_FEATURES?: Record<string, boolean>;
    GPO_SETTINGS?: Record<string, unknown>;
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
