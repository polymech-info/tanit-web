/**
 * Browser-use-style interaction flashes (corner brackets).
 * Closed shadow host — not harvested / not in page-model zone discovery.
 * Port of browser_use.browser.session.highlight_interaction_element.
 */

export const INTERACTION_HOST_ATTR = "data-tanit-interaction-host";

const DEFAULT_COLOR = "rgb(255, 127, 39)";
const DEFAULT_DURATION_MS = 1000;

let host: HTMLElement | null = null;
let root: ShadowRoot | null = null;

export function isInteractionChrome(node: Node | null): boolean {
  if (!(node instanceof Element)) return false;
  if (node.hasAttribute(INTERACTION_HOST_ATTR)) return true;
  if (node.hasAttribute("data-tanit-interaction-highlight")) return true;
  try {
    return Boolean(node.closest?.(`[${INTERACTION_HOST_ATTR}]`));
  } catch {
    return false;
  }
}

function ensureRoot(): ShadowRoot | null {
  if (root?.host?.isConnected) return root;
  if (typeof document === "undefined" || !document.body) return null;
  host = document.createElement("div");
  host.setAttribute(INTERACTION_HOST_ATTR, "true");
  host.style.cssText =
    "position:fixed;inset:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:2147483647;";
  document.body.appendChild(host);
  root = host.attachShadow({ mode: "closed" });
  return root;
}

export type InteractionFlashKind = "click" | "type" | "select" | string;

export function flashInteraction(
  element: Element,
  kind: InteractionFlashKind = "click",
  options?: { color?: string; durationMs?: number },
): void {
  try {
    if (!(element instanceof Element) || !element.isConnected) return;
    const shadow = ensureRoot();
    if (!shadow) return;

    const rect = element.getBoundingClientRect();
    if (rect.width < 1 && rect.height < 1) return;

    const color = options?.color || DEFAULT_COLOR;
    const duration = Math.max(200, Math.min(options?.durationMs ?? DEFAULT_DURATION_MS, 5000));

    const maxCorner = 20;
    const minCorner = 8;
    const cornerSize = Math.max(
      minCorner,
      Math.min(maxCorner, Math.min(rect.width, rect.height) * 0.35),
    );
    const borderWidth = 3;
    const startOffset = 10;
    const finalOffset = -3;

    const container = document.createElement("div");
    container.setAttribute("data-tanit-interaction-highlight", "true");
    container.setAttribute("data-action", kind);
    container.style.cssText = `
      position: fixed;
      left: ${rect.left}px;
      top: ${rect.top}px;
      width: ${rect.width}px;
      height: ${rect.height}px;
      pointer-events: none;
      z-index: 2147483647;
    `;

    const corners: Array<{
      pos: "top-left" | "top-right" | "bottom-left" | "bottom-right";
      startX: number;
      startY: number;
      finalX: number;
      finalY: number;
    }> = [
      { pos: "top-left", startX: -startOffset, startY: -startOffset, finalX: finalOffset, finalY: finalOffset },
      { pos: "top-right", startX: startOffset, startY: -startOffset, finalX: -finalOffset, finalY: finalOffset },
      { pos: "bottom-left", startX: -startOffset, startY: startOffset, finalX: finalOffset, finalY: -finalOffset },
      { pos: "bottom-right", startX: startOffset, startY: startOffset, finalX: -finalOffset, finalY: -finalOffset },
    ];

    for (const corner of corners) {
      const bracket = document.createElement("div");
      bracket.style.cssText = `
        position: absolute;
        width: ${cornerSize}px;
        height: ${cornerSize}px;
        pointer-events: none;
        transition: transform 0.15s ease-out;
      `;
      if (corner.pos === "top-left") {
        bracket.style.top = "0";
        bracket.style.left = "0";
        bracket.style.borderTop = `${borderWidth}px solid ${color}`;
        bracket.style.borderLeft = `${borderWidth}px solid ${color}`;
      } else if (corner.pos === "top-right") {
        bracket.style.top = "0";
        bracket.style.right = "0";
        bracket.style.borderTop = `${borderWidth}px solid ${color}`;
        bracket.style.borderRight = `${borderWidth}px solid ${color}`;
      } else if (corner.pos === "bottom-left") {
        bracket.style.bottom = "0";
        bracket.style.left = "0";
        bracket.style.borderBottom = `${borderWidth}px solid ${color}`;
        bracket.style.borderLeft = `${borderWidth}px solid ${color}`;
      } else {
        bracket.style.bottom = "0";
        bracket.style.right = "0";
        bracket.style.borderBottom = `${borderWidth}px solid ${color}`;
        bracket.style.borderRight = `${borderWidth}px solid ${color}`;
      }
      bracket.style.transform = `translate(${corner.startX}px, ${corner.startY}px)`;
      container.appendChild(bracket);
      // Animate inward on next frame
      requestAnimationFrame(() => {
        bracket.style.transform = `translate(${corner.finalX}px, ${corner.finalY}px)`;
      });
    }

    const badge = document.createElement("div");
    badge.textContent = kind;
    badge.style.cssText = `
      position: absolute;
      left: 0;
      top: 0;
      transform: translateY(calc(-100% - 4px));
      background: ${color};
      color: #fff;
      font: 600 10px/1.2 ui-monospace, Consolas, monospace;
      padding: 2px 5px;
      border-radius: 3px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      white-space: nowrap;
    `;
    container.appendChild(badge);

    shadow.appendChild(container);
    window.setTimeout(() => {
      container.style.opacity = "0";
      container.style.transition = "opacity 0.3s ease-out";
      window.setTimeout(() => container.remove(), 300);
    }, duration);
  } catch {
    // Never fail the action if highlighting fails.
  }
}
