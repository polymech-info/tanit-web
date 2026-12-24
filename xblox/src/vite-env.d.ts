
declare module "virtual:xblox-palette" {
  const palette: { blocks?: unknown[] };
  export default palette;
}

declare global {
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
