import { useMemo, type ReactNode } from "react";

/** Payload from the office reader (`view markdown`). No host or shell imports. */
export type OfficeCell = {
  sheet: string;
  ref: string;
  value: string;
};

export type OfficeDocumentModel = {
  format?: string;
  markdown?: string;
  cells?: OfficeCell[];
};

type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "table"; header: string[]; rows: string[][] }
  | { kind: "list"; items: string[] }
  | { kind: "paragraph"; text: string };

function rewriteHyperlinkFields(markdown: string): string {
  return markdown.replace(
    /HYPERLINK\s+"([^"]+)"(?:\s+\\l\s+"([^"]+)")?\s*\*{0,3}([^\s*]*)\*{0,3}/g,
    (_match, url: string, anchor: string | undefined, shown: string) => {
      const href = anchor ? `${url}#${anchor}` : url;
      const label = shown || href;
      return `[${label}](${href})`;
    },
  );
}

function inlineNodes(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let plain = "";
  let key = 0;
  const flush = () => {
    if (!plain) return;
    out.push(plain);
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
        out.push(
          <a key={`${keyPrefix}-a${key}`} href={href} target="_blank" rel="noreferrer" className="text-sky-700 underline dark:text-sky-300">
            {text.slice(i + 1, labelEnd)}
          </a>,
        );
        key += 1;
        i = hrefEnd + 1;
        continue;
      }
    }
    if (text[i] === "\n") {
      flush();
      out.push(<br key={`${keyPrefix}-n${key}`} />);
      key += 1;
      i += 1;
      continue;
    }
    if (text[i] === "*") {
      let run = 0;
      while (text[i + run] === "*") run += 1;
      const markerLen = Math.min(run, 3);
      const marker = "*".repeat(markerLen);
      const start = i + markerLen;
      const end = text.indexOf(marker, start);
      const inner = end > start ? text.slice(start, end) : "";
      // A following run's opener sits against this closer (`***` + `***` → `******`).
      // Take only this marker and leave the extra stars for the next run.
      if (run === markerLen && end > start && !inner.includes("*")) {
        flush();
        const innerNodes = inlineNodes(inner, `${keyPrefix}-i${key}`);
        if (markerLen === 3) {
          out.push(
            <strong key={`${keyPrefix}-b${key}`}>
              <em>{innerNodes}</em>
            </strong>,
          );
        } else if (markerLen === 2) {
          out.push(<strong key={`${keyPrefix}-s${key}`}>{innerNodes}</strong>);
        } else {
          out.push(<em key={`${keyPrefix}-e${key}`}>{innerNodes}</em>);
        }
        key += 1;
        i = end + markerLen;
        continue;
      }
      plain += "*";
      i += 1;
      continue;
    }
    if (text.startsWith("http://", i) || text.startsWith("https://", i)) {
      const match = /^https?:\/\/[^\s<>\]]+/.exec(text.slice(i));
      if (match) {
        const href = match[0].replace(/[.,;:]+$/, "");
        flush();
        out.push(
          <a key={`${keyPrefix}-u${key}`} href={href} target="_blank" rel="noreferrer" className="text-sky-700 underline dark:text-sky-300">
            {href}
          </a>,
        );
        key += 1;
        i += href.length;
        continue;
      }
    }
    const mail = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.exec(text.slice(i));
    if (mail && (i === 0 || !/[A-Za-z0-9._%+-]/.test(text[i - 1]))) {
      flush();
      out.push(
        <a key={`${keyPrefix}-m${key}`} href={`mailto:${mail[0]}`} className="text-sky-700 underline dark:text-sky-300">
          {mail[0]}
        </a>,
      );
      key += 1;
      i += mail[0].length;
      continue;
    }
    plain += text[i];
    i += 1;
  }
  flush();
  return out;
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

function parseBlocks(markdown: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of rewriteHyperlinkFields(markdown).split(/\n\s*\n/)) {
    const lines = chunk.split("\n").filter((line) => line.trim().length > 0);
    if (lines.length === 0) continue;
    const heading = /^(#{1,6})\s+(.*)$/.exec(lines[0]);
    if (heading && lines.length === 1) {
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2] });
      continue;
    }
    if (lines.every((line) => line.trim().startsWith("- "))) {
      blocks.push({ kind: "list", items: lines.map((line) => line.trim().slice(2)) });
      continue;
    }
    if (lines[0].trim().startsWith("|")) {
      const rows = lines.map(splitRow);
      const header = rows[0] ?? [];
      const body = isRule(rows[1] ?? []) ? rows.slice(2) : rows.slice(1);
      blocks.push({ kind: "table", header, rows: body });
      continue;
    }
    blocks.push({ kind: "paragraph", text: lines.join("\n") });
  }
  return blocks;
}

function colIndex(letters: string): number {
  let value = 0;
  for (const ch of letters) {
    const code = ch.toUpperCase().charCodeAt(0);
    if (code < 65 || code > 90) return 0;
    value = value * 26 + (code - 64);
  }
  return value;
}

function parseRef(ref: string): { col: number; row: number } | null {
  const match = /^([A-Za-z]+)(\d+)$/.exec(ref.trim());
  if (!match) return null;
  const col = colIndex(match[1]);
  const row = Number(match[2]);
  if (col < 1 || !Number.isFinite(row) || row < 1) return null;
  return { col, row };
}

export type OfficeSheetGrid = {
  name: string;
  rows: string[][];
};

export function officeSheetGrids(cells: OfficeCell[]): OfficeSheetGrid[] {
  const sheets: OfficeSheetGrid[] = [];
  const byName = new Map<string, { grid: string[][]; maxCol: number; maxRow: number }>();
  for (const cell of cells) {
    const pos = parseRef(cell.ref);
    if (!pos) continue;
    const name = cell.sheet || "Sheet";
    let sheet = byName.get(name);
    if (!sheet) {
      sheet = { grid: [], maxCol: 0, maxRow: 0 };
      byName.set(name, sheet);
      sheets.push({ name, rows: [] });
    }
    sheet.maxCol = Math.max(sheet.maxCol, pos.col);
    sheet.maxRow = Math.max(sheet.maxRow, pos.row);
    const row = (sheet.grid[pos.row - 1] ??= []);
    row[pos.col - 1] = cell.value;
  }
  for (const sheet of sheets) {
    const built = byName.get(sheet.name);
    if (!built) continue;
    const rows: string[][] = [];
    for (let r = 0; r < built.maxRow; r += 1) {
      const src = built.grid[r] ?? [];
      const row: string[] = [];
      for (let c = 0; c < built.maxCol; c += 1) row.push(src[c] ?? "");
      rows.push(row);
    }
    sheet.rows = rows;
  }
  return sheets;
}

function MarkdownBody({ markdown }: { markdown: string }) {
  const blocks = useMemo(() => parseBlocks(markdown), [markdown]);
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-4 py-4 text-sm text-slate-900 dark:text-slate-100">
      {blocks.map((block, index) => {
        if (block.kind === "heading") {
          const Tag = `h${block.level}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
          return (
            <Tag key={index} className="font-semibold">
              {inlineNodes(block.text, `h${index}`)}
            </Tag>
          );
        }
        if (block.kind === "list") {
          return (
            <ul key={index} className="list-disc pl-5">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{inlineNodes(item, `l${index}-${itemIndex}`)}</li>
              ))}
            </ul>
          );
        }
        if (block.kind === "table") {
          return (
            <div key={index} className="overflow-auto">
              <table className="border-collapse text-left">
                <thead>
                  <tr>
                    {block.header.map((cell, cellIndex) => (
                      <th key={cellIndex} className="border border-slate-300 px-2 py-1 font-semibold dark:border-slate-600">
                        {inlineNodes(cell, `th${index}-${cellIndex}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex} className="border border-slate-300 px-2 py-1 dark:border-slate-600">
                          {inlineNodes(cell, `td${index}-${rowIndex}-${cellIndex}`)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return <p key={index}>{inlineNodes(block.text, `p${index}`)}</p>;
      })}
    </div>
  );
}

function CellGrid({ cells }: { cells: OfficeCell[] }) {
  const sheets = useMemo(() => officeSheetGrids(cells), [cells]);
  return (
    <div className="flex flex-col gap-6 px-3 py-3 text-sm text-slate-900 dark:text-slate-100">
      {sheets.map((sheet) => (
        <section key={sheet.name}>
          <h2 className="mb-2 font-semibold">{sheet.name}</h2>
          <div className="overflow-auto">
            <table className="border-collapse text-left">
              <tbody>
                {sheet.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((value, colIndex) => (
                      <td key={colIndex} className="whitespace-nowrap border border-slate-300 px-2 py-1 dark:border-slate-600">
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

export function OfficeDocument({ model }: { model: OfficeDocumentModel }) {
  const cells = model.cells ?? [];
  if (cells.length > 0) return <CellGrid cells={cells} />;
  if (model.markdown) return <MarkdownBody markdown={model.markdown} />;
  return null;
}
