/** Viewport frame shown while the agent is driving this tab. */

const ROOT_ID = "tanit-agent-control";
const REV = 1;

type Labels = {
  title: string;
  takeControl: string;
};

type ControlApi = {
  rev: number;
  arm: (labels: Labels) => void;
  disarm: () => void;
};

type ControlHost = Window & {
  __tanitAgentControl?: ControlApi;
};

const control = {
  title: "Tanit is using this page",
  takeControl: "Take Control",
};

function root(): HTMLDivElement {
  let el = document.getElementById(ROOT_ID) as HTMLDivElement | null;
  if (el) return el;
  el = document.createElement("div");
  el.id = ROOT_ID;
  el.setAttribute("role", "status");
  el.style.cssText = [
    "position:fixed",
    "inset:0",
    "z-index:2147483646",
    "pointer-events:none",
    "box-sizing:border-box",
    "border:3px solid #7c3aed",
    "box-shadow:inset 0 0 0 1px rgba(124,58,237,0.35)",
  ].join(";");

  const bar = document.createElement("div");
  bar.style.cssText = [
    "position:absolute",
    "top:12px",
    "left:50%",
    "transform:translateX(-50%)",
    "display:flex",
    "align-items:center",
    "gap:10px",
    "max-width:calc(100% - 24px)",
    "padding:6px 8px 6px 12px",
    "border-radius:999px",
    "background:#111827",
    "color:#f8fafc",
    "box-shadow:0 10px 28px rgba(0,0,0,0.35)",
    "font:13px/1.2 ui-sans-serif,system-ui,sans-serif",
    "pointer-events:auto",
  ].join(";");

  const dot = document.createElement("span");
  dot.setAttribute("aria-hidden", "true");
  dot.style.cssText = [
    "width:8px",
    "height:8px",
    "border-radius:999px",
    "background:#a78bfa",
    "box-shadow:0 0 0 4px rgba(167,139,250,0.28)",
    "flex:0 0 auto",
  ].join(";");

  const title = document.createElement("span");
  title.dataset.tanitControl = "title";
  title.style.cssText = "min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";

  const button = document.createElement("button");
  button.type = "button";
  button.dataset.tanitControl = "take";
  button.style.cssText = [
    "flex:0 0 auto",
    "border:0",
    "border-radius:999px",
    "padding:6px 12px",
    "background:#7c3aed",
    "color:#fff",
    "font:inherit",
    "font-weight:650",
    "cursor:pointer",
  ].join(";");
  button.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    disarm();
    chrome.runtime.sendMessage({ type: "tanit-take-control" });
  });

  bar.append(dot, title, button);
  el.append(bar);
  document.documentElement.appendChild(el);
  return el;
}

function paint(): void {
  const el = root();
  const title = el.querySelector("[data-tanit-control='title']");
  const button = el.querySelector("[data-tanit-control='take']");
  if (title) title.textContent = control.title;
  if (button) {
    button.textContent = control.takeControl;
    button.setAttribute("aria-label", control.takeControl);
  }
}

function arm(labels: Labels): void {
  if (labels?.title) control.title = labels.title;
  if (labels?.takeControl) control.takeControl = labels.takeControl;
  paint();
}

function disarm(): void {
  document.getElementById(ROOT_ID)?.remove();
}

const api: ControlApi = { rev: REV, arm, disarm };
(window as ControlHost).__tanitAgentControl = api;
