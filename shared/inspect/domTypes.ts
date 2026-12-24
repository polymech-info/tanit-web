export interface DomRect {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  left: number;
  right: number;
  bottom: number;
}

export interface DomSelectors {
  id?: string;
  css?: string;
  xpath?: string;
  dataTestId?: string;
  aria?: string;
  name?: string;
}

export interface DomFrameInfo {
  url: string;
  crossOrigin: boolean;
}

export interface DomElementSnapshot {
  tag: string;
  id: string;
  classes: string[];
  name: string;
  role: string;
  ariaLabel: string;
  text: string;
  innerText: string;
  value: string;
  href: string;
  src: string;
  placeholder: string;
  type: string;
  bounds: DomRect;
  selectors: DomSelectors;
  attributes: Record<string, string>;
  shadow: "none" | "open" | "closed";
  frame?: DomFrameInfo;
  childCount: number;
  html: string;
  markdown: string;
  /** Plain speakable text: cleaned clone innerText (noise/hidden stripped). */
  speakText: string;
}

export interface InspectTabTarget {
  tabUrlIncludes?: string;
  tabTitleIncludes?: string;
  /** Screen coordinates from the Win32 pick — disambiguates multi-window Chrome. */
  screenX?: number;
  screenY?: number;
}

export interface InspectAtPointPayload extends InspectTabTarget {
  /** Client coordinates relative to the tab's render surface. */
  x: number;
  y: number;
  /**
   * `css`: CSS pixels (getBoundingClientRect).
   * `physical`: device pixels from Win32 ScreenToClient on the render HWND —
   * divided by devicePixelRatio before hit-testing.
   * Default: `physical` when screenX/screenY are present (native picker), else `css`.
   */
  coordinateSpace?: "css" | "physical";
  /** Cap innerText/text/value fields; 0 or omitted = unlimited. */
  textMaxChars?: number;
  /** Cap cleaned HTML; 0 = unlimited. Probe default is 8 MiB when omitted. */
  htmlMaxChars?: number;
  /** Cap probe markdown; 0 = unlimited. Probe default is 2 MiB when omitted. */
  markdownMaxChars?: number;
}

export interface InspectSelectorPayload extends InspectTabTarget {
  selector: string;
  textMaxChars?: number;
  htmlMaxChars?: number;
  markdownMaxChars?: number;
}

export interface InspectElementData {
  url: string;
  title: string;
  element: DomElementSnapshot;
}

export interface GetSelectedTextPayload extends InspectTabTarget {}

export interface SelectedTextData {
  text: string;
}
