import { stripAdvertising } from "./adStrip";

const NOISE_TAG_SELECTOR = "script,style,noscript,iframe,svg,template";



const HIDDEN_CLASS_MARKERS = [

  "sr-only",

  "visually-hidden",

  "screen-reader",

  "screenreader",

] as const;



const INLINE_FORMAT_TAGS = new Set(["B", "STRONG", "EM", "I"]);



function containsIgnoreCase(haystack: string, needle: string): boolean {

  return haystack.toLowerCase().includes(needle.toLowerCase());

}



function isDecorativeText(text: string): boolean {

  const trimmed = text.trim();

  if (!trimmed) return true;

  return /^[\s=*\-–—>•·]+$/.test(trimmed);

}



function hasHiddenClass(element: Element): boolean {

  const raw = element.className;

  if (typeof raw !== "string" || !raw) return false;

  const lower = raw.toLowerCase();

  return HIDDEN_CLASS_MARKERS.some((marker) => lower.includes(marker));

}



function isHelpAnchor(anchor: HTMLAnchorElement): boolean {

  const text = anchor.textContent?.trim() ?? "";

  const lowerText = text.toLowerCase();

  if (/^(\*?\s*-->\s*)?(ayuda|help|tutorial)\b/.test(lowerText)) return true;

  if (lowerText.includes("se abre en ventana nueva") && text.length < 120) return true;



  return false;

}



function shouldRemoveElement(element: Element, root: Element): boolean {

  if (element === root) return false;

  if (element.hasAttribute("hidden")) return true;

  if (element.getAttribute("aria-hidden") === "true") return true;

  if (hasHiddenClass(element)) return true;

  if (element instanceof HTMLAnchorElement && isHelpAnchor(element)) return true;

  return false;

}



function unwrapJavascriptLinks(root: Element): void {

  for (const anchor of Array.from(root.querySelectorAll("a[href]"))) {

    const href = anchor.getAttribute("href") ?? "";

    if (!href.trim().toLowerCase().startsWith("javascript:")) continue;

    const text = anchor.textContent?.trim() ?? "";

    if (!text) {

      anchor.remove();

      continue;

    }

    const span = document.createElement("span");

    span.textContent = text;

    anchor.replaceWith(span);

  }

}



function normalizeLinkText(root: Element): void {

  for (const anchor of Array.from(root.querySelectorAll("a"))) {

    const text = anchor.textContent ?? "";

    const normalized = text.replace(/^\s*[-–—]\s*/, "").trim();

    if (normalized && normalized !== text.trim()) anchor.textContent = normalized;

  }

}



function ensureTrailingSpace(textNode: Text): void {

  if (textNode.textContent && !/\s$/.test(textNode.textContent)) {

    textNode.textContent = `${textNode.textContent} `;

  }

}



function ensureSpaceBeforeInlineLinks(root: Element): void {

  for (const anchor of Array.from(root.querySelectorAll("a"))) {

    const prev = anchor.previousSibling;

    if (prev instanceof Text) {

      ensureTrailingSpace(prev);

      continue;

    }

    if (prev instanceof Element && INLINE_FORMAT_TAGS.has(prev.tagName)) {

      const last = prev.lastChild;

      if (last instanceof Text) {

        ensureTrailingSpace(last);

      } else {

        anchor.parentNode?.insertBefore(document.createTextNode(" "), anchor);

      }

    }

  }



  for (const inline of Array.from(root.querySelectorAll("b, strong, em, i"))) {

    const next = inline.nextSibling;

    if (!(next instanceof HTMLAnchorElement)) continue;

    const last = inline.lastChild;

    if (last instanceof Text) {

      ensureTrailingSpace(last);

    } else {

      inline.parentNode?.insertBefore(document.createTextNode(" "), next);

    }

  }

}



function listItemLabelText(item: HTMLLIElement): string | null {

  const label = item.querySelector("label, b, strong");

  if (!label) return null;

  const labelText = label.textContent?.trim() ?? "";

  if (!labelText) return null;

  const itemText = item.textContent?.trim() ?? "";

  if (itemText !== labelText) return null;

  return labelText;

}



function mergeAdjacentLabelValueListItems(root: Element): void {

  for (const list of Array.from(root.querySelectorAll("ul, ol"))) {

    const items = Array.from(list.children).filter(

      (child): child is HTMLLIElement => child.tagName === "LI",

    );

    for (let i = 0; i < items.length - 1; i += 1) {

      const labelItem = items[i]!;

      const valueItem = items[i + 1]!;

      const label = listItemLabelText(labelItem);

      const value = valueItem.textContent?.trim() ?? "";

      if (!label || !value) continue;

      if (valueItem.querySelector("label")) continue;

      labelItem.textContent = `${label}: ${value}`;

      valueItem.remove();

    }

  }

}



function cellText(cell: Element): string {

  return cell.textContent?.trim() ?? "";

}



function extractLabelText(cell: Element): string {

  const bold = cell.querySelector("b, strong, label");

  return (bold?.textContent ?? cell.textContent)?.trim() ?? "";

}



function cellIsLabelOnly(cell: Element): boolean {

  const text = cellText(cell);

  if (!text) return true;

  if (cell.tagName === "TH") return true;

  const bold = cell.querySelector("b, strong, label");

  return Boolean(bold && bold.textContent?.trim() === text);

}



function tableBodyRows(table: HTMLTableElement): HTMLTableRowElement[] {

  const tbody = table.tBodies[0];

  if (tbody) return Array.from(tbody.rows);

  return Array.from(table.rows).filter((row) => row.parentElement?.tagName !== "THEAD");

}



function tableSectionTitle(table: HTMLTableElement): string | null {

  const title = table.getAttribute("title")?.trim();

  if (title) return title;

  const sectionHeader = table.querySelector("thead th[colspan], thead tr:only-child th:only-child");

  const text = sectionHeader?.textContent?.trim() ?? "";

  return text.length > 0 ? text : null;

}



function rowHasPlainValues(row: HTMLTableRowElement): boolean {

  const tds = Array.from(row.cells).filter((cell) => cell.tagName === "TD");

  if (tds.length === 0) return false;

  if (tds.every(cellIsLabelOnly)) return false;

  if (tds.length === 1) return Boolean(cellText(tds[0]!) && !cellIsLabelOnly(tds[0]!));

  if (tds.length === 2 && cellIsLabelOnly(tds[0]!) && !cellIsLabelOnly(tds[1]!)) {

    return Boolean(cellText(tds[1]!));

  }

  return tds.some((td) => cellText(td) && !cellIsLabelOnly(td));

}



function tableHasValueRows(table: HTMLTableElement): boolean {

  return tableBodyRows(table).some((row) => rowHasPlainValues(row));

}



function ensureTableBody(table: HTMLTableElement): HTMLTableSectionElement {

  if (table.tBodies[0]) return table.tBodies[0]!;

  const tbody = document.createElement("tbody");

  for (const row of Array.from(table.querySelectorAll(":scope > tr"))) {

    tbody.appendChild(row);

  }

  table.appendChild(tbody);

  return tbody;

}



function mergeAdjacentTables(root: Element): void {

  for (const parent of [root, ...Array.from(root.querySelectorAll("*"))]) {

    const children = Array.from(parent.children);

    for (let i = children.length - 1; i > 0; i -= 1) {

      const curr = children[i];

      const prev = children[i - 1];

      if (!(curr instanceof HTMLTableElement) || !(prev instanceof HTMLTableElement)) continue;

      if (!curr.isConnected || !prev.isConnected) continue;

      const title = prev.getAttribute("title")?.trim();

      if (!title || title !== curr.getAttribute("title")?.trim()) continue;



      const prevBody = ensureTableBody(prev);

      for (const row of tableBodyRows(curr)) {

        prevBody.appendChild(row);

      }

      curr.remove();

    }

  }

}



function flattenTableToListItems(table: HTMLTableElement): string[] | null {

  const items: string[] = [];

  const sectionTitle = tableSectionTitle(table);

  if (sectionTitle) items.push(sectionTitle);



  const rows = tableBodyRows(table);

  for (let i = 0; i < rows.length; i += 1) {

    const row = rows[i]!;

    const cells = Array.from(row.cells);



    if (cells.length === 2 && cellIsLabelOnly(cells[0]!) && !cellIsLabelOnly(cells[1]!)) {

      const label = extractLabelText(cells[0]!);

      const value = cellText(cells[1]!);

      if (label) items.push(value ? `${label}: ${value}` : `${label}:`);

      continue;

    }



    if (cells.length === 1 && cellIsLabelOnly(cells[0]!)) {

      const label = extractLabelText(cells[0]!);

      if (label) items.push(`${label}:`);

      continue;

    }



    if (cells.length >= 2 && cells.every(cellIsLabelOnly)) {

      const labels = cells.map(extractLabelText);

      const next = rows[i + 1];

      if (next && rowHasPlainValues(next)) {

        const values = Array.from(next.cells).map(cellText);

        for (let c = 0; c < labels.length; c += 1) {

          const label = labels[c] ?? "";

          const value = values[c] ?? "";

          if (label && value) items.push(`${label}: ${value}`);

        }

        i += 1;

      }

    }

  }



  const dataItems = sectionTitle ? items.slice(1) : items;

  if (dataItems.length === 0) return null;

  return items;

}



function replaceTableWithList(table: HTMLTableElement, items: string[]): void {

  const sectionTitle = tableSectionTitle(table);

  const ul = document.createElement("ul");

  for (const item of items) {

    const li = document.createElement("li");

    if (sectionTitle && item === sectionTitle) {

      const strong = document.createElement("strong");

      strong.textContent = item;

      li.appendChild(strong);

    } else {

      li.textContent = item;

    }

    ul.appendChild(li);

  }

  table.replaceWith(ul);

}



function normalizeTablesForMarkdown(root: Element): void {

  mergeAdjacentTables(root);



  for (const table of Array.from(root.querySelectorAll("table"))) {

    const items = flattenTableToListItems(table);

    if (items !== null) {

      replaceTableWithList(table, items);

    } else if (!tableHasValueRows(table)) {

      table.remove();

    }

  }

}



function stripEventHandlers(root: Element): void {

  for (const node of Array.from(root.querySelectorAll("*"))) {

    for (const attr of Array.from(node.attributes)) {

      if (attr.name.toLowerCase().startsWith("on")) node.removeAttribute(attr.name);

    }

  }

}



function removeEmptyElements(root: Element): void {

  let changed = true;

  while (changed) {

    changed = false;

    for (const node of Array.from(root.querySelectorAll("*"))) {

      if (node === root) continue;

      if (node.children.length === 0 && !(node.textContent?.trim())) {

        node.remove();

        changed = true;

      }

    }

  }

}



/** Strip ads, hidden nodes, help/tutorial links, and decorative separator text before markdown. */
export function cleanElementForMarkdown(root: Element): void {
  stripAdvertising(root, typeof location !== "undefined" ? location.hostname : "");

  root.querySelectorAll(NOISE_TAG_SELECTOR).forEach((node) => node.remove());



  const elements = Array.from(root.querySelectorAll("*"));

  for (let i = elements.length - 1; i >= 0; i -= 1) {

    const element = elements[i]!;

    if (shouldRemoveElement(element, root)) element.remove();

  }



  unwrapJavascriptLinks(root);

  normalizeLinkText(root);

  mergeAdjacentLabelValueListItems(root);

  normalizeTablesForMarkdown(root);



  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

  const decorative: Text[] = [];

  let node: Node | null = walker.nextNode();

  while (node) {

    if (node instanceof Text && isDecorativeText(node.textContent ?? "")) {

      decorative.push(node);

    }

    node = walker.nextNode();

  }

  decorative.forEach((textNode) => textNode.remove());



  stripEventHandlers(root);

  removeEmptyElements(root);

  ensureSpaceBeforeInlineLinks(root);

}


