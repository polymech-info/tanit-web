import {
  DrawingTypeEnum,
  ImageSourceType,
  ObjectRelativeFromH,
  ObjectRelativeFromV,
  PositionedObjectLayoutType,
  RichTextBuilder,
  type IDocDrawingBase,
  type IDocumentData,
} from "@univerjs/core";

type Span = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  href?: string;
};

const HEADING_SIZE = [22, 18, 16, 14, 13, 12];

function rewriteHyperlinkFields(markdown: string): string {
  return markdown.replace(
    /HYPERLINK\s+"([^"]+)"(?:\s+\\l\s+"([^"]+)")?\s*\*{0,3}([^\s*]*)\*{0,3}/g,
    (_match, url: string, anchor: string | undefined, shown: string) => {
      const href = anchor ? `${url}#${anchor}` : url;
      return `[${shown || href}](${href})`;
    },
  );
}

function inlineSpans(input: string): Span[] {
  const text = input.replace(/\\\|/g, "|");
  const spans: Span[] = [];
  let plain = "";
  const flush = () => {
    if (!plain) return;
    spans.push({ text: plain });
    plain = "";
  };
  let i = 0;
  while (i < text.length) {
    if (text[i] === "[") {
      const labelEnd = text.indexOf("](", i + 1);
      const hrefEnd = labelEnd > i ? text.indexOf(")", labelEnd + 2) : -1;
      const href = hrefEnd > labelEnd ? text.slice(labelEnd + 2, hrefEnd) : "";
      if (labelEnd > i && /^(https?:\/\/|mailto:)/i.test(href)) {
        flush();
        spans.push({ text: text.slice(i + 1, labelEnd) || href, href });
        i = hrefEnd + 1;
        continue;
      }
    }
    if (text[i] === "*") {
      let run = 0;
      while (text[i + run] === "*") run += 1;
      const markerLen = Math.min(run, 3);
      const marker = "*".repeat(markerLen);
      const start = i + markerLen;
      const end = text.indexOf(marker, start);
      const inner = end > start ? text.slice(start, end) : "";
      if (run === markerLen && end > start && !inner.includes("*")) {
        flush();
        spans.push({
          text: inner,
          bold: markerLen >= 2,
          italic: markerLen !== 2,
        });
        i = end + markerLen;
        continue;
      }
    }
    if (text.startsWith("http://", i) || text.startsWith("https://", i)) {
      const match = /^https?:\/\/[^\s<>\]]+/.exec(text.slice(i));
      if (match) {
        const href = match[0].replace(/[.,;:]+$/, "");
        flush();
        spans.push({ text: href, href });
        i += href.length;
        continue;
      }
    }
    plain += text[i];
    i += 1;
  }
  flush();
  return spans.length > 0 ? spans : [{ text: "" }];
}

function appendSpans(doc: RichTextBuilder, spans: Span[], extra?: { fontSize?: number; bold?: boolean }) {
  for (const span of spans) {
    if (!span.text) continue;
    if (span.href) {
      doc.link(span.text, span.href);
      continue;
    }
    const style = {
      ...(extra?.fontSize ? { fontSize: extra.fontSize } : {}),
      ...((span.bold || extra?.bold) ? { bold: true } : {}),
      ...(span.italic ? { italic: true } : {}),
    };
    if (Object.keys(style).length > 0) doc.span(span.text, style);
    else doc.text(span.text);
  }
}

function splitRow(line: string): string[] {
  let body = line.trim();
  if (body.startsWith("|")) body = body.slice(1);
  if (body.endsWith("|")) body = body.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < body.length; i += 1) {
    if (body[i] === "\\" && body[i + 1] === "|") {
      cur += "|";
      i += 1;
      continue;
    }
    if (body[i] === "|") {
      cells.push(cur.trim());
      cur = "";
      continue;
    }
    cur += body[i];
  }
  cells.push(cur.trim());
  return cells;
}

function isRule(cells: string[]): boolean {
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

const IMAGE_MARK = "\uE000";
const IMAGE_LINE = /^!\[([^\]]*)\]\(((?:data:image\/|blob:)[^)]+)\)$/;

export type OfficeImageBox = { width: number; height: number };

type OfficeImage = OfficeImageBox & { alt: string; src: string };

function imageLine(chunk: string): { alt: string; src: string } | null {
  const match = IMAGE_LINE.exec(chunk.trim());
  if (!match) return null;
  return { alt: match[1].trim(), src: match[2] };
}

/** Data URLs embedded by the office reader, in document order, without duplicates. */
export function officeImageSources(markdown: string): string[] {
  const seen = new Set<string>();
  const sources: string[] = [];
  for (const chunk of rewriteHyperlinkFields(markdown).split(/\n\s*\n/)) {
    const image = imageLine(chunk);
    if (!image || seen.has(image.src)) continue;
    seen.add(image.src);
    sources.push(image.src);
  }
  return sources;
}

function imageDrawing(unitId: string, id: string, image: OfficeImage): IDocDrawingBase {
  return {
    drawingId: id,
    unitId,
    subUnitId: unitId,
    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
    imageSourceType: ImageSourceType.BASE64,
    source: image.src,
    title: image.alt,
    description: image.alt,
    layoutType: PositionedObjectLayoutType.INLINE,
    transform: { left: 0, top: 0, width: image.width, height: image.height, angle: 0 },
    docTransform: {
      angle: 0,
      size: { width: image.width, height: image.height },
      positionH: { relativeFrom: ObjectRelativeFromH.CHARACTER, posOffset: 0 },
      positionV: { relativeFrom: ObjectRelativeFromV.LINE, posOffset: 0 },
    },
  } as IDocDrawingBase;
}

function attachImages(data: IDocumentData, images: OfficeImage[]) {
  const body = data.body;
  if (!body || images.length === 0) return;
  const drawings = { ...(data.drawings ?? {}) };
  const order = [...(data.drawingsOrder ?? [])];
  const blocks = [...(body.customBlocks ?? [])];
  let next = "";
  let imageIndex = 0;
  for (const char of body.dataStream) {
    if (char !== IMAGE_MARK) {
      next += char;
      continue;
    }
    const image = images[imageIndex];
    imageIndex += 1;
    if (!image) {
      next += " ";
      continue;
    }
    const id = `img-${imageIndex}`;
    blocks.push({ startIndex: next.length, blockId: id });
    drawings[id] = imageDrawing(data.id, id, image);
    order.push(id);
    next += "\b";
  }
  body.dataStream = next;
  body.customBlocks = blocks;
  data.drawings = drawings;
  data.drawingsOrder = order;
}

/** Univer Docs snapshot from the office reader's markdown. */
export function officeDocumentData(
  markdown: string,
  title: string,
  sizes?: Map<string, OfficeImageBox>,
): IDocumentData {
  const doc = RichTextBuilder.create();
  const images: OfficeImage[] = [];
  const chunks = rewriteHyperlinkFields(markdown).split(/\n\s*\n/).map((chunk) => chunk.trim()).filter(Boolean);
  let opened = false;
  const open = (spaceAfter = 8) => {
    if (opened) doc.paragraph({ spaceAfter });
    else doc.paragraph({ spaceAfter });
    opened = true;
  };

  for (const chunk of chunks) {
    const image = imageLine(chunk);
    if (image) {
      const box = sizes?.get(image.src) ?? { width: 480, height: 320 };
      images.push({ ...image, ...box });
      open(8);
      doc.text(IMAGE_MARK);
      continue;
    }
    const lines = chunk.split("\n").filter((line) => line.trim().length > 0);
    if (lines.length === 0) continue;
    const heading = /^(#{1,6})\s+(.*)$/.exec(lines[0]);
    if (heading && lines.length === 1) {
      const level = heading[1].length;
      open(level === 1 ? 12 : 8);
      appendSpans(doc, inlineSpans(heading[2]), { fontSize: HEADING_SIZE[level - 1], bold: true });
      continue;
    }
    if (lines.every((line) => line.trim().startsWith("- "))) {
      for (const line of lines) {
        open(2);
        doc.text("• ");
        appendSpans(doc, inlineSpans(line.trim().slice(2)));
      }
      continue;
    }
    if (lines[0].trim().startsWith("|")) {
      const rows = lines.map(splitRow);
      const body = isRule(rows[1] ?? []) ? [rows[0], ...rows.slice(2)] : rows;
      body.forEach((row, rowIndex) => {
        open(2);
        row.forEach((cell, cellIndex) => {
          if (cellIndex > 0) doc.text("\t");
          appendSpans(doc, inlineSpans(cell), rowIndex === 0 ? { bold: true } : undefined);
        });
      });
      continue;
    }
    open(8);
    appendSpans(doc, inlineSpans(lines.join("\n")));
  }

  if (!opened) doc.text("");
  const data = doc.getData();
  data.id = "viewer-doc";
  data.title = title;
  data.disabled = true;
  data.documentStyle = {
    ...data.documentStyle,
    pageSize: { width: 794, height: 1123 },
    marginTop: 64,
    marginBottom: 64,
    marginLeft: 72,
    marginRight: 72,
    textStyle: { ...data.documentStyle?.textStyle, fs: 11 },
  };
  attachImages(data, images);
  if (images.length > 0) {
    data.resources = [
      ...(data.resources ?? []),
      {
        name: "DOC_DRAWING_PLUGIN",
        data: JSON.stringify({
          data: data.drawings ?? {},
          order: data.drawingsOrder ?? [],
        }),
      },
    ];
  }
  return data;
}
