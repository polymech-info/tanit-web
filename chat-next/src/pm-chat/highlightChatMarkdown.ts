/**
 * Prism syntax highlight for fenced code in chat markdown (.pm-md).
 * Mirrors apps/viewer-next TextViewerPane language set / aliasing.
 */
type PrismLike = {
  languages: Record<string, unknown>;
  highlightElement: (el: Element) => void;
};

let prismPromise: Promise<PrismLike> | null = null;

async function loadPrism(): Promise<PrismLike> {
  if (!prismPromise) {
    prismPromise = (async () => {
      const Prism = (await import("prismjs")).default as PrismLike;
      // Grammars that use extend() must load after their parent — parallel
      // imports race and prism-cpp hits undefined `c` (`class-name`).
      await import("prismjs/components/prism-clike");
      await import("prismjs/components/prism-markup");
      await import("prismjs/components/prism-javascript");
      await import("prismjs/components/prism-c");
      await Promise.all([
        import("prismjs/components/prism-typescript"),
        import("prismjs/components/prism-cpp"),
        import("prismjs/components/prism-go"),
        import("prismjs/components/prism-markdown"),
        import("prismjs/components/prism-json"),
        import("prismjs/components/prism-bash"),
        import("prismjs/components/prism-css"),
        import("prismjs/components/prism-python"),
        import("prismjs/components/prism-rust"),
        import("prismjs/components/prism-sql"),
        import("prismjs/components/prism-yaml"),
        import("prismjs/components/prism-toml"),
      ]);
      return Prism;
    })().catch((err) => {
      prismPromise = null;
      throw err;
    });
  }
  return prismPromise;
}

/** Fence info-string → Prism grammar id */
const LANG_ALIASES: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  py: "python",
  rs: "rust",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  bat: "bash",
  cmd: "bash",
  console: "bash",
  powershell: "bash",
  ps1: "bash",
  pwsh: "bash",
  terminal: "bash",
  yml: "yaml",
  h: "c",
  hpp: "cpp",
  cc: "cpp",
  cxx: "cpp",
  html: "markup",
  xml: "markup",
  svg: "markup",
  md: "markdown",
};

function resolvePrismLang(raw: string): string {
  const key = raw.trim().toLowerCase();
  if (!key) return "";
  return LANG_ALIASES[key] ?? key;
}

/** Highlight every fenced `<pre><code class="language-…">` under `root`. */
export async function highlightMarkdownCodeBlocks(root: HTMLElement): Promise<void> {
  const Prism = await loadPrism();

  root.querySelectorAll<HTMLElement>(".pm-md pre > code").forEach((code) => {
    if (code.dataset.pmHighlighted === "1") return;

    const match = /(?:^|\s)language-([\w+-]+)/.exec(code.className);
    const rawLang = match?.[1] ?? "";
    const lang = resolvePrismLang(rawLang);

    // Mermaid is hydrated separately (ChatMermaidBlock → mermaid SVG).
    if (lang === "mermaid" || lang === "mmd" || rawLang === "mermaid" || rawLang === "mmd") {
      code.dataset.pmHighlighted = "1";
      return;
    }

    if (lang && lang !== rawLang && match) {
      code.className = code.className.replace(`language-${match[1]}`, `language-${lang}`);
    }
    if (!lang) {
      // Plain fence — still mark so we don't retry every effect pass.
      code.dataset.pmHighlighted = "1";
      return;
    }
    if (!Prism.languages[lang]) {
      code.dataset.pmHighlighted = "1";
      return;
    }

    try {
      Prism.highlightElement(code);
    } catch {
      /* keep unhighlighted text */
    }
    code.dataset.pmHighlighted = "1";
  });
}
