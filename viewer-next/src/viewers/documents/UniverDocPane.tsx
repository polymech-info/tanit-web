import { useEffect, useRef } from "react";
import { createUniver, LocaleType } from "@univerjs/presets";
import { UniverDocsCorePreset } from "@univerjs/preset-docs-core";
import docsCoreEnUS from "@univerjs/preset-docs-core/locales/en-US";
import { UniverDocsDrawingPreset } from "@univerjs/preset-docs-drawing";
import docsDrawingEnUS from "@univerjs/preset-docs-drawing/locales/en-US";
import "@univerjs/preset-docs-core/lib/index.css";
import "@univerjs/preset-docs-drawing/lib/index.css";
import { DocSelectionManagerService } from "@univerjs/docs";
import { IDrawingManagerService } from "@univerjs/drawing";
import { postToHost } from "@/bridge/hostBridge";
import { officeDocumentData, officeImageSources, type OfficeImageBox } from "@/viewers/documents/officeDocSnapshot";

export type DocSelection = {
  text: string;
  line: number;
};

function measureImage(src: string): Promise<OfficeImageBox> {
  const fallback = { width: 480, height: 320 };
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(fallback), 4000);
    const finish = (box: OfficeImageBox) => {
      window.clearTimeout(timer);
      resolve(box);
    };
    img.onload = () => {
      const naturalW = img.naturalWidth || fallback.width;
      const naturalH = img.naturalHeight || fallback.height;
      const width = Math.min(640, naturalW);
      const height = Math.max(1, Math.round((width * naturalH) / naturalW));
      finish({ width, height });
    };
    img.onerror = () => finish(fallback);
    img.src = src;
  });
}

function caretFromStream(stream: string, start: number, end: number) {
  const from = Math.max(0, Math.min(start, end));
  const to = Math.max(from, Math.max(start, end));
  const selected = stream.slice(from, to).replace(/[\r\0]/g, "");
  const before = stream.slice(0, from).replace(/\r/g, "");
  const endBefore = stream.slice(0, to).replace(/\r/g, "");
  const startLines = before.split("\n");
  const endLines = endBefore.split("\n");
  return {
    line: startLines.length,
    column: (startLines[startLines.length - 1] ?? "").length + 1,
    endLine: endLines.length,
    endColumn: (endLines[endLines.length - 1] ?? "").length + 1,
    selectedText: selected.length > 800 ? selected.slice(0, 800) : selected,
  };
}

export function UniverDocPane({
  markdown,
  path,
  title,
  onSelect,
}: {
  markdown: string;
  path: string;
  title: string;
  onSelect: (selection: DocSelection | null) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const pathRef = useRef(path);
  pathRef.current = path;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let univer: { dispose: () => void } | null = null;
    let disposable: { dispose: () => void } | null = null;
    let revealStop = 0;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
      if (cancelled || !host.isConnected) return;
      try {
        const sizes = new Map<string, OfficeImageBox>();
        const sources = officeImageSources(markdown);
        if (sources.length > 0) {
          await Promise.all(sources.map(async (src) => {
            sizes.set(src, await measureImage(src));
          }));
        }
        if (cancelled || !host.isConnected) return;
        const data = officeDocumentData(markdown, title, sizes);
        const stream = data.body?.dataStream ?? "";
        const created = createUniver({
          locale: LocaleType.EN_US,
          locales: { [LocaleType.EN_US]: { ...docsCoreEnUS, ...docsDrawingEnUS } },
          darkMode: false,
          presets: [
            UniverDocsCorePreset({
              container: host,
              header: false,
              toolbar: false,
              footer: false,
              contextMenu: false,
            }),
            UniverDocsDrawingPreset(),
          ],
        });
        if (cancelled || !host.isConnected) {
          window.setTimeout(() => {
            try { created.univer.dispose(); } catch { /* already gone */ }
          }, 0);
          return;
        }
        univer = created.univer;
        const document = created.univerAPI.createDocument(data);
        const unitId = document.getId();
        const showDrawings = () => {
          const manager = created.univer.__getInjector().get(IDrawingManagerService);
          const existing = manager.getDrawingData(unitId, unitId) ?? {};
          if (Object.keys(existing).length === 0 && data.drawings) {
            const stored = Object.fromEntries(Object.entries(data.drawings).map(([id, drawing]) => [
              id,
              { ...drawing, unitId, subUnitId: unitId, hidden: false },
            ]));
            manager.registerDrawingData(unitId, {
              [unitId]: { data: stored, order: data.drawingsOrder ?? [] },
            });
            manager.initializeNotification(unitId);
          }
          const hidden = Object.values(manager.getDrawingData(unitId, unitId) ?? {}).filter((drawing) => drawing.hidden === true);
          if (hidden.length > 0) manager.refreshTransform(hidden.map((drawing) => ({ ...drawing, hidden: false })));
        };
        try {
          showDrawings();
        } catch {
          // Layout publishes the drawings a moment later.
        }
        revealStop = window.setTimeout(() => {
          try { showDrawings(); } catch { /* document already closed */ }
        }, 400);
        void document.getPermission().setReadOnly().catch(() => undefined);
        const selection = created.univer.__getInjector().get(DocSelectionManagerService);
        const publish = () => {
          const range = selection.getTextRanges()?.[0];
          if (!range) {
            onSelectRef.current(null);
            return;
          }
          const caret = caretFromStream(stream, range.startOffset, range.endOffset);
          onSelectRef.current(caret.selectedText ? { text: caret.selectedText, line: caret.line } : null);
          postToHost({
            t: "vw_editor_caret",
            path: pathRef.current,
            line: caret.line,
            column: caret.column,
            startLine: caret.line,
            startColumn: caret.column,
            endLine: caret.endLine,
            endColumn: caret.endColumn,
            selectedText: caret.selectedText,
          });
        };
        const onPointer = () => publish();
        host.addEventListener("pointerup", onPointer);
        host.addEventListener("keyup", onPointer);
        disposable = {
          dispose: () => {
            host.removeEventListener("pointerup", onPointer);
            host.removeEventListener("keyup", onPointer);
            postToHost({
              t: "vw_editor_caret",
              path: pathRef.current,
              line: 0,
              column: 0,
              startLine: 0,
              startColumn: 0,
              endLine: 0,
              endColumn: 0,
              selectedText: "",
            });
          },
        };
      } catch (error) {
        if (cancelled || !host.isConnected) return;
        host.replaceChildren();
        host.textContent = error instanceof Error ? error.message : "Rich document failed to open";
      }
      })();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearTimeout(revealStop);
      const selection = disposable;
      const instance = univer;
      disposable = null;
      univer = null;
      window.setTimeout(() => {
        try {
          selection?.dispose();
          instance?.dispose();
        } catch {
          // The host node is already detached when React commits the unmount.
        }
      }, 0);
    };
  }, [markdown, title]);

  return <div ref={hostRef} className="h-full min-h-0 w-full" />;
}
