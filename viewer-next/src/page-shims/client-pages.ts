import { onHostMessage, postToHost } from "@/bridge/hostBridge";
import type { Page, UserProfile } from "@/modules/pages/types";

export type FetchUserPageResponse = {
  page: Page;
  userProfile: UserProfile;
  childPages?: { id: string; title: string; slug: string }[];
};

export type RootPageContent = {
  pages: Record<string, any>;
  version: string;
  lastUpdated: number;
};

export type PageRouteParams = {
  owner: string;
  slug: string;
  orgSlug?: string;
};

export type PageEmailPreviewUrlParams = PageRouteParams & {
  token?: string | null;
  lang?: string;
};

type LocalPagePayload = {
  page: Page;
  userProfile?: UserProfile | null;
  childPages?: { id: string; title: string; slug: string }[];
  userVariables?: Record<string, unknown>;
};

let localPayload: LocalPagePayload | null = null;

export function setLocalPagePayload(payload: LocalPagePayload): void {
  localPayload = {
    ...payload,
    page: { ...payload.page },
    userProfile: payload.userProfile ?? null,
    childPages: payload.childPages ?? [],
  };
}

const fallbackProfile: UserProfile = {
  id: "local",
  username: "local",
  display_name: "Local Page",
  avatar_url: null,
};

const responseFromLocal = (): FetchUserPageResponse | null => {
  if (!localPayload?.page) return null;
  return {
    page: localPayload.page,
    userProfile: localPayload.userProfile ?? fallbackProfile,
    childPages: localPayload.childPages ?? [],
  };
};

const saveLocalPayload = async () => {
  if (!localPayload) return;
  await postSaveToHost(JSON.stringify(localPayload, null, 2));
};

const postSaveToHost = (content: string): Promise<void> => {
  if (typeof window === "undefined" || !(window as any).chrome?.webview?.postMessage) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const cleanup = onHostMessage((data) => {
      if (data.t !== "vw_save_file_result") return;
      window.clearTimeout(timer);
      cleanup();
      if (data.ok === true) resolve();
      else reject(new Error(typeof data.error === "string" ? data.error : "Failed to save page"));
    });

    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("Timed out waiting for host save"));
    }, 10_000);

    postToHost({ t: "vw_save_file", content });
  });
};

const encodeSegment = (value: string) => encodeURIComponent(value);

export const getUserPageApiPath = (identifier: string, slug: string, lang?: string) => {
  const params = new URLSearchParams();
  if (lang) params.set("lang", lang);
  const qs = params.toString();
  return `/api/user-page/${encodeSegment(identifier)}/${encodeSegment(slug)}${qs ? `?${qs}` : ""}`;
};

export const getPageLayoutId = (pageId: string) => (pageId.startsWith("page-") ? pageId : `page-${pageId}`);

export const buildPageRootContent = (layoutId: string, layout: any): RootPageContent => ({
  pages: { [layoutId]: layout },
  version: "1.0.0",
  lastUpdated: Date.now(),
});

export const getUserPageRoutePath = ({ owner, slug, orgSlug }: PageRouteParams) => {
  const ownerSegment = encodeSegment(owner);
  const slugSegment = encodeSegment(slug);
  return orgSlug
    ? `/org/${encodeSegment(orgSlug)}/user/${ownerSegment}/pages/${slugSegment}`
    : `/user/${ownerSegment}/pages/${slugSegment}`;
};

export const getPageEmailPreviewPath = (page: PageRouteParams) => `${getUserPageRoutePath(page)}/email-preview`;

export const getPageEmailSendPath = (page: PageRouteParams, lang?: string) => {
  const params = new URLSearchParams();
  if (lang) params.set("lang", lang);
  const qs = params.toString();
  return `${getUserPageRoutePath(page)}/email-send${qs ? `?${qs}` : ""}`;
};

export const getPageEmailPreviewUrl = ({ token, lang, ...page }: PageEmailPreviewUrlParams) => {
  const params = new URLSearchParams();
  if (token) params.set("token", token);
  if (lang) params.set("lang", lang);
  const qs = params.toString();
  return `${getPageEmailPreviewPath(page)}${qs ? `?${qs}` : ""}`;
};

export const fetchUserPage = async (): Promise<FetchUserPageResponse | null> => responseFromLocal();

export const fetchOriginalUserPage = async (): Promise<FetchUserPageResponse> => {
  const response = responseFromLocal();
  if (!response) throw new Error("No local page loaded");
  return response;
};

export const fetchPageById = async (id: string): Promise<Page | null> => {
  const page = localPayload?.page;
  return page && page.id === id ? page : null;
};

export const fetchUserPages = async () => {
  return localPayload?.page ? [localPayload.page] : [];
};

export const fetchPageDetailsById = async (pageId: string): Promise<FetchUserPageResponse | null> => {
  const page = localPayload?.page;
  if (!page || page.id !== pageId) return null;
  return responseFromLocal();
};

export const createPage = async (pageData: Partial<Page>): Promise<Page> => {
  const now = new Date().toISOString();
  const page: Page = {
    id: pageData.id || crypto.randomUUID(),
    title: pageData.title || "Untitled Page",
    slug: pageData.slug || pageData.id || "untitled",
    is_public: pageData.is_public ?? true,
    visible: pageData.visible ?? true,
    updated_at: pageData.updated_at || now,
    created_at: pageData.created_at || now,
    ...pageData,
  } as Page;
  setLocalPagePayload({ page, userProfile: localPayload?.userProfile, childPages: localPayload?.childPages });
  await saveLocalPayload();
  return page;
};

export const updatePage = async (pageId: string, updates: Partial<Page>): Promise<Page> => {
  if (!localPayload?.page || localPayload.page.id !== pageId) {
    throw new Error(`Local page ${pageId} is not loaded`);
  }
  localPayload = {
    ...localPayload,
    page: {
      ...localPayload.page,
      ...updates,
      updated_at: new Date().toISOString(),
    },
  };
  await saveLocalPayload();
  return localPayload.page;
};

export const deletePage = async (): Promise<void> => {
  throw new Error("Deleting local .page files is not supported from the viewer");
};

export const updatePageMeta = async (pageId: string, metaUpdates: any) => {
  const current = localPayload?.page;
  if (!current || current.id !== pageId) throw new Error("Page not found");
  return updatePage(pageId, { meta: { ...(current.meta ?? {}), ...metaUpdates } });
};

export const fetchPageVersions = async () => [];
export const createPageVersion = async () => null;
export const deletePageVersion = async () => undefined;
export const restorePageVersion = async () => null;
export const sendUserPageEmail = async () => ({ success: false, error: "Email is disabled in local page viewer" });
export const fetchPageEmailPreviewBlob = async (): Promise<Blob | null> => null;
