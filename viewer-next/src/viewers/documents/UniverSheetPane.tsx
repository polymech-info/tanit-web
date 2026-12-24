import { useEffect, useRef } from "react";
import { createUniver, darkBlueTheme, defaultTheme, LocaleType } from "@univerjs/presets";
import { UniverSheetsCorePreset } from "@univerjs/preset-sheets-core";
import sheetsCoreEnUS from "@univerjs/preset-sheets-core/locales/en-US";
import "@univerjs/preset-sheets-core/lib/index.css";
import type { IRange, IWorkbookData } from "@univerjs/core";
import { CalculationMode } from "@univerjs/sheets-formula";
import type { SheetGrid } from "@/viewers/documents/sheetGrid";
import { selectionFromGrid, type SheetSelection } from "@/viewers/documents/sheetSelection";

/** Neutral dark sheet. darkBlueTheme's page fill is navy, and cells with no color draw in black. */
function sheetTheme(dark: boolean) {
  if (!dark) return defaultTheme;
  return {
    ...darkBlueTheme,
    gray: {
      ...darkBlueTheme.gray,
      0: "#141414",
      50: "#1e1e1e",
      100: "#2a2a2a",
      200: "#3a3a3a",
      300: "#4a4a4a",
      400: "#6b6b6b",
    },
    primary: {
      ...darkBlueTheme.primary,
      50: "#1a1a1a",
      100: "#242424",
      200: "#303030",
    },
  };
}

const DARK_CELL_TEXT = { cl: { rgb: "#e4e4e7" } };

function workbookData(grids: SheetGrid[], dark: boolean): Partial<IWorkbookData> {
  const sheets: IWorkbookData["sheets"] = {};
  for (const grid of grids) {
    const cellData: IWorkbookData["sheets"][string]["cellData"] = {};
    let columns = 1;
    grid.rows.forEach((row, r) => {
      columns = Math.max(columns, row.length);
      row.forEach((value, c) => {
        if (!value) return;
        const line = (cellData[r] ??= {});
        line[c] = dark ? { v: value, s: DARK_CELL_TEXT } : { v: value };
      });
    });
    sheets[grid.id] = {
      id: grid.id,
      name: grid.name,
      rowCount: Math.max(grid.rows.length, 1),
      columnCount: Math.max(columns, 1),
      cellData,
      ...(dark ? { defaultStyle: DARK_CELL_TEXT } : {}),
    };
  }
  return {
    id: "viewer-sheet",
    sheetOrder: grids.map((grid) => grid.id),
    sheets,
    ...(dark ? { defaultStyle: { cl: { rgb: "#e4e4e7" } } } : {}),
  };
}

function selectionFromRange(grids: SheetGrid[], sheetId: string, range: IRange): SheetSelection | null {
  const grid = grids.find((item) => item.id === sheetId);
  if (!grid) return null;
  const r1 = range.startRow;
  const c1 = range.startColumn;
  const r2 = range.endRow;
  const c2 = range.endColumn;
  return selectionFromGrid(grid.name, grid.rows, r1, c1, r2, c2);
}

export function UniverSheetPane({
  grids,
  onSelect,
}: {
  grids: SheetGrid[];
  onSelect: (selection: SheetSelection | null) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const gridsRef = useRef(grids);
  gridsRef.current = grids;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let univer: { dispose: () => void } | null = null;
    let disposable: { dispose: () => void } | null = null;
    let cancelled = false;
    // Dev StrictMode runs this effect, cleans it up, then runs it again.
    // Creating Univer in that first pass disposes its React root mid-commit and the sheet never paints.
    const timer = window.setTimeout(() => {
      if (cancelled || !host.isConnected) return;
      const dark = document.documentElement.classList.contains("dark");
      try {
        const created = createUniver({
          locale: LocaleType.EN_US,
          locales: { [LocaleType.EN_US]: sheetsCoreEnUS },
          // Inverted tokens already encode dark. darkMode would restyle chrome with gray-800, which is light in this palette.
          darkMode: false,
          theme: sheetTheme(dark),
          presets: [
            UniverSheetsCorePreset({
              container: host,
              header: false,
              toolbar: false,
              contextMenu: false,
              formulaBar: false,
              formula: { initialFormulaComputing: CalculationMode.NO_CALCULATION },
              footer: {
                sheetBar: true,
                statisticBar: false,
                menus: false,
                zoomSlider: false,
                addSheetButtonConfig: { show: false },
              },
            }),
          ],
        });
        univer = created.univer;
        const workbook = created.univerAPI.createWorkbook(workbookData(gridsRef.current, dark));
        workbook.setEditable(false);
        const publish = () => {
          const sheet = workbook.getActiveSheet();
          const range = sheet?.getSelection()?.getActiveRange()?.getRange();
          const sheetId = sheet?.getSheetId();
          if (!range || !sheetId) return;
          onSelectRef.current(selectionFromRange(gridsRef.current, sheetId, range));
        };
        const selectionEvent = created.univerAPI.addEvent(created.univerAPI.Event.SelectionChanged, publish);
        publish();
        const later = window.setTimeout(publish, 50);
        disposable = {
          dispose: () => {
            window.clearTimeout(later);
            selectionEvent.dispose();
          },
        };
      } catch (error) {
        host.replaceChildren();
        const message = error instanceof Error ? error.message : "Rich sheet failed to open";
        host.textContent = message;
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      try {
        disposable?.dispose();
        univer?.dispose();
      } catch {
        // The host node is already detached when React commits the unmount.
      }
    };
  }, [grids]);

  return <div ref={hostRef} className="h-full min-h-0 w-full" />;
}
