/** Tanit chat credit offers page. */
export const TANIT_CHAT_OFFERS_URL = "https://tanit.polymech.info/user/cgo/pages/tanit-chat-offers";

/** Tanit Chat on the Chrome Web Store. */
export const TANIT_CHROME_WEBSTORE_URL =
  "https://chromewebstore.google.com/detail/tanit-chat/hophhmifpnfjlknfgofjpbpgmahkhmhh";

/** WinFsp release index. A letter mount needs this driver. */
export const WINFSP_DOWNLOAD_URL = "https://winfsp.dev/rel/";

/**
 * Tanit on Google Play. Leave empty until the listing exists;
 * `companionAppLinks` hides a row with no URL.
 */
export const TANIT_ANDROID_PLAY_URL = "";

export type CompanionAppId = "chrome" | "winfsp" | "android";

export type CompanionAppLink = {
  id: CompanionAppId;
  url: string;
};

const COMPANION_APP_LINKS: readonly CompanionAppLink[] = [
  { id: "chrome", url: TANIT_CHROME_WEBSTORE_URL },
  { id: "winfsp", url: WINFSP_DOWNLOAD_URL },
  { id: "android", url: TANIT_ANDROID_PLAY_URL },
];

/** Companion installs that have a public URL. */
export function companionAppLinks(): CompanionAppLink[] {
  return COMPANION_APP_LINKS.filter((item) => item.url.length > 0);
}
