// Build-time fallback for the lazy XBlox fence widget.
//
// The real widget (./XbloxFenceWidget) pulls in the whole XBlox runtime via
// `@/xblox/*`, `@/schema/*` and the xblox app source. Hosts that reuse the
// shared MarkdownRenderer but do NOT configure those aliases (e.g. the `home`
// app) redirect this module to this fallback in their webpack `resolve.alias`,
// so the markdown renderer compiles without the XBlox dependency graph.
//
// At runtime it renders the raw fenced source as a code block instead of an
// interactive builder. Such hosts are not expected to display xblox fences.

type XbloxFenceFallbackProps = {
  source?: string;
} & Record<string, unknown>;

export function XbloxFenceWidget({ source = "" }: XbloxFenceFallbackProps) {
  return (
    <pre className="pm-xblox-fallback" aria-label="XBlox block (preview unavailable)">
      <code>{source}</code>
    </pre>
  );
}

export default XbloxFenceWidget;
