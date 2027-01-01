export const CHAT_SEARCH_OPEN_EVENT = "pm-chat-search-open";

export type ChatSearchOpenDetail = {
  query?: string;
};

export function openChatSearch(query?: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<ChatSearchOpenDetail>(CHAT_SEARCH_OPEN_EVENT, {
    detail: { query },
  }));
}
