import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import {
  BUILDER_HIDE_PALETTE_BELOW,
  BUILDER_HIDE_PROPS_BELOW,
  LOG_MIN_HEIGHT,
  constrainPanelWidths,
  persistLogCollapsed,
  persistLogHeight,
  persistPaletteCollapsed,
  persistPaletteStuck,
  persistPanelWidths,
  persistPropsCollapsed,
  persistPropsStuck,
  readLogCollapsed,
  readLogHeight,
  readPaletteCollapsed,
  readPaletteStuck,
  readPanelWidths,
  readPropsCollapsed,
  readPropsStuck,
  styles,
  type PanelWidths,
} from "../builderTypes";
import { builderRefs } from "../builderRefs";

type InitialCollapsedPanels = {
  palette?: boolean;
  properties?: boolean;
  runLog?: boolean;
} | undefined;

type UseBuilderPanelLayoutArgs = {
  showPalettePanel: boolean;
  showPropertiesPanel: boolean;
  initialCollapsedPanels?: InitialCollapsedPanels;
};

export function useBuilderPanelLayout({
  showPalettePanel,
  showPropertiesPanel,
  initialCollapsedPanels,
}: UseBuilderPanelLayoutArgs) {
  const [panelWidths, setPanelWidths] = useState<PanelWidths>(readPanelWidths);
  const [paletteCollapsed, setPaletteCollapsed] = useState(
    () => initialCollapsedPanels?.palette ?? readPaletteCollapsed(),
  );
  const [propsCollapsed, setPropsCollapsed] = useState(
    () => initialCollapsedPanels?.properties ?? readPropsCollapsed(),
  );
  const [logCollapsed, setLogCollapsed] = useState(
    () => initialCollapsedPanels?.runLog ?? readLogCollapsed(),
  );
  const [builderWidth, setBuilderWidth] = useState(0);
  const [paletteStuck, setPaletteStuck] = useState(readPaletteStuck);
  const [propsStuck, setPropsStuck] = useState(readPropsStuck);
  const [logHeight, setLogHeight] = useState(readLogHeight);

  const userPaletteCollapsedRef = useRef(initialCollapsedPanels?.palette ?? readPaletteCollapsed());
  const userPropsCollapsedRef = useRef(initialCollapsedPanels?.properties ?? readPropsCollapsed());
  const paletteStuckRef = useRef(readPaletteStuck());
  const propsStuckRef = useRef(readPropsStuck());

  const applyResponsivePanels = useCallback((width: number) => {
    setBuilderWidth(width);
    const forcePalette = width > 0
      && width < BUILDER_HIDE_PALETTE_BELOW
      && showPalettePanel
      && !paletteStuckRef.current;
    const forceProps = width > 0
      && width < BUILDER_HIDE_PROPS_BELOW
      && showPropertiesPanel
      && !propsStuckRef.current;
    const nextPalette = forcePalette || userPaletteCollapsedRef.current;
    const nextProps = forceProps || userPropsCollapsedRef.current;
    setPaletteCollapsed((current) => (current === nextPalette ? current : nextPalette));
    setPropsCollapsed((current) => (current === nextProps ? current : nextProps));
  }, [showPalettePanel, showPropertiesPanel]);

  const togglePaletteCollapsed = useCallback(() => {
    setPaletteCollapsed((current) => {
      const next = !current;
      const narrow = builderWidth > 0 && builderWidth < BUILDER_HIDE_PALETTE_BELOW;
      if (next) {
        paletteStuckRef.current = false;
        setPaletteStuck(false);
        persistPaletteStuck(false);
      } else if (narrow) {
        paletteStuckRef.current = true;
        setPaletteStuck(true);
        persistPaletteStuck(true);
      } else {
        paletteStuckRef.current = false;
        setPaletteStuck(false);
        persistPaletteStuck(false);
      }
      userPaletteCollapsedRef.current = next;
      persistPaletteCollapsed(next);
      return next;
    });
  }, [builderWidth]);

  const togglePropsCollapsed = useCallback(() => {
    setPropsCollapsed((current) => {
      const next = !current;
      const narrow = builderWidth > 0 && builderWidth < BUILDER_HIDE_PROPS_BELOW;
      if (next) {
        propsStuckRef.current = false;
        setPropsStuck(false);
        persistPropsStuck(false);
      } else if (narrow) {
        propsStuckRef.current = true;
        setPropsStuck(true);
        persistPropsStuck(true);
      } else {
        propsStuckRef.current = false;
        setPropsStuck(false);
        persistPropsStuck(false);
      }
      userPropsCollapsedRef.current = next;
      persistPropsCollapsed(next);
      return next;
    });
  }, [builderWidth]);

  const shellStyle = useMemo(
    () => ({
      ...styles.shell,
      "--xblox-palette-width": `${panelWidths.palette}px`,
      "--xblox-props-width": `${panelWidths.props}px`,
    }) as CSSProperties,
    [panelWidths],
  );

  const panelsStyle = useMemo(
    () => ({
      ...styles.panels,
      gridTemplateColumns: `${showPalettePanel ? (paletteCollapsed ? "0px 0px" : `${panelWidths.palette}px 2px`) : ""} minmax(0, 1fr) ${showPropertiesPanel ? (propsCollapsed ? "0px 0px" : `2px ${panelWidths.props}px`) : ""}`.trim(),
    }) as CSSProperties,
    [panelWidths, paletteCollapsed, propsCollapsed, showPalettePanel, showPropertiesPanel],
  );

  const centerStackStyle = useMemo(
    () => ({ "--xblox-log-height": `${logHeight}px` }) as CSSProperties,
    [logHeight],
  );

  const constrainLogHeight = useCallback((height: number) => {
    const stackHeight = builderRefs.centerStack.current?.getBoundingClientRect().height ?? 0;
    const max = stackHeight > 0 ? Math.max(LOG_MIN_HEIGHT, Math.floor(stackHeight / 2)) : 360;
    return Math.max(LOG_MIN_HEIGHT, Math.min(max, height));
  }, []);

  useEffect(() => {
    persistPanelWidths(panelWidths);
  }, [panelWidths]);

  useEffect(() => {
    persistLogCollapsed(logCollapsed);
  }, [logCollapsed]);

  useEffect(() => {
    persistLogHeight(logHeight);
  }, [logHeight]);

  useEffect(() => {
    const stack = builderRefs.centerStack.current;
    if (!stack) return;

    let frame = 0;
    const syncLogHeightToStack = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setLogHeight((current) => {
          const next = constrainLogHeight(current);
          return next === current ? current : next;
        });
      });
    };

    syncLogHeightToStack();
    const observer = new ResizeObserver(syncLogHeightToStack);
    observer.observe(stack);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [constrainLogHeight]);

  useEffect(() => {
    const builder = builderRefs.builder.current;
    if (!builder) return;

    let frame = 0;
    const syncPanelWidthsToContainer = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const width = builder.getBoundingClientRect().width;
        applyResponsivePanels(width);
        setPanelWidths((current) => {
          const next = constrainPanelWidths(current, width);
          return next.palette === current.palette && next.props === current.props ? current : next;
        });
      });
    };

    syncPanelWidthsToContainer();
    const observer = new ResizeObserver(syncPanelWidthsToContainer);
    observer.observe(builder);
    window.addEventListener("resize", syncPanelWidthsToContainer);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", syncPanelWidthsToContainer);
    };
  }, [applyResponsivePanels]);

  const startResize = useCallback((side: "palette" | "props", startX: number, startWidth: number) => {
    const onPointerMove = (event: globalThis.PointerEvent) => {
      const delta = event.clientX - startX;
      setPanelWidths((current) => {
        const containerWidth = builderRefs.builder.current?.getBoundingClientRect().width ?? window.innerWidth;
        if (side === "palette") {
          return constrainPanelWidths({ ...current, palette: startWidth + delta }, containerWidth, "props");
        }
        return constrainPanelWidths({ ...current, props: startWidth - delta }, containerWidth, "palette");
      });
    };
    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      document.body.classList.remove("xblox-resizing-panels");
    };
    document.body.classList.add("xblox-resizing-panels");
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  }, []);

  const expandPropsPanel = useCallback(() => {
    userPropsCollapsedRef.current = false;
    persistPropsCollapsed(false);
    setPropsCollapsed(false);
  }, []);

  const startLogResize = useCallback((startY: number, startHeight: number) => {
    const onPointerMove = (event: globalThis.PointerEvent) => {
      const delta = startY - event.clientY;
      setLogHeight(constrainLogHeight(startHeight + delta));
    };
    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      document.body.classList.remove("xblox-resizing-panels");
    };
    document.body.classList.add("xblox-resizing-panels");
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  }, [constrainLogHeight]);

  return {
    panelWidths,
    paletteCollapsed,
    propsCollapsed,
    logCollapsed,
    setLogCollapsed,
    logHeight,
    paletteStuck,
    propsStuck,
    userPropsCollapsedRef,
    shellStyle,
    panelsStyle,
    centerStackStyle,
    togglePaletteCollapsed,
    togglePropsCollapsed,
    expandPropsPanel,
    startResize,
    startLogResize,
  };
}
