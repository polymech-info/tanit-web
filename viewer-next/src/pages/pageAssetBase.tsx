import { createContext, useContext, type ReactNode } from "react";

export type PageAssetBase = {
  /** `https://<markdown-assets-vhost>/` mapped to the page file's parent folder. */
  baseUrl?: string;
  /** Absolute path of the page file. Relatives resolve against its parent. */
  documentPath?: string;
  assetEpoch?: number;
};

const PageAssetBaseContext = createContext<PageAssetBase>({});

export function PageAssetBaseProvider({
  value,
  children,
}: {
  value: PageAssetBase;
  children: ReactNode;
}) {
  return <PageAssetBaseContext.Provider value={value}>{children}</PageAssetBaseContext.Provider>;
}

export function usePageAssetBase(): PageAssetBase {
  return useContext(PageAssetBaseContext);
}
