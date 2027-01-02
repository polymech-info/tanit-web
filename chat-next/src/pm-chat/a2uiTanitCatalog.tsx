import { type CSSProperties, useEffect, useMemo, useState } from "react";
import DOMPurify from "dompurify";
import { z } from "zod";
import {
  Check,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Code2,
  Copy,
  Droplets,
  ExternalLink as ExternalLinkIcon,
  MapPin,
  Maximize2,
  Minimize2,
  RotateCcw,
  Sparkles,
  Sun,
  Thermometer,
  Wind,
} from "lucide-react";
import { createComponentImplementation, type ReactCatalogComponent } from "@a2ui/react";
import { Catalog } from "@a2ui/web_core";
import { basicCatalog as basicCatalogV09 } from "@a2ui/web_core/v0_9/basic_catalog";
import { basicCatalog as basicCatalogV1 } from "@a2ui/web_core/catalogs/basic/v1";

import { PM_A2UI_HTML_ENABLED } from "./chatConstants";
import { copyTextToClipboard } from "./textUtils";

// ── Map component ────────────────────────────────────────────────────────────

const MarkerSchema = z.object({
  id: z.string().optional(),
  label: z.string().optional(),
  name: z.string().optional(),
  lat: z.number(),
  lng: z.number().optional(),
  lon: z.number().optional(),
  category: z.string().optional(),
  description: z.string().optional(),
});

const MapApi = {
  name: "Map",
  schema: z.object({
    title: z.string().optional(),
    center: z
      .object({
        lat: z.number(),
        lng: z.number().optional(),
        lon: z.number().optional(),
      })
      .optional(),
    lat: z.number().optional(),
    lng: z.number().optional(),
    lon: z.number().optional(),
    zoom: z.number().optional(),
    height: z.number().optional(),
    route: z.boolean().optional(),
    selected: z.string().optional(),
    markers: z.array(MarkerSchema).optional(),
  }),
};

type NormalizedMarker = {
  label: string;
  lat: number;
  lng: number;
  category?: string;
  description?: string;
};

function normalizeMarkers(raw?: Array<z.infer<typeof MarkerSchema>>): NormalizedMarker[] {
  if (!Array.isArray(raw)) return [];
  const out: NormalizedMarker[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const m = raw[i];
    if (!m || typeof m.lat !== "number" || !Number.isFinite(m.lat)) continue;
    const lng = typeof m.lng === "number" ? m.lng : m.lon;
    if (typeof lng !== "number" || !Number.isFinite(lng)) continue;
    out.push({
      label: (m.label || m.name || `Pin ${i + 1}`).trim(),
      lat: m.lat,
      lng,
      category: m.category,
      description: m.description,
    });
  }
  return out;
}

function osmEmbedUrl(lat: number, lng: number, zoom: number, markers: NormalizedMarker[]): string {
  const clampedZoom = Math.max(2, Math.min(18, Math.round(zoom)));
  const span = 360 / Math.pow(2, clampedZoom + 1);
  let minLat = lat - span * 0.55;
  let maxLat = lat + span * 0.55;
  let minLng = lng - span;
  let maxLng = lng + span;

  if (markers.length >= 2) {
    minLat = Math.min(...markers.map((m) => m.lat));
    maxLat = Math.max(...markers.map((m) => m.lat));
    minLng = Math.min(...markers.map((m) => m.lng));
    maxLng = Math.max(...markers.map((m) => m.lng));
    const padLat = Math.max((maxLat - minLat) * 0.25, 0.005);
    const padLng = Math.max((maxLng - minLng) * 0.25, 0.008);
    minLat -= padLat;
    maxLat += padLat;
    minLng -= padLng;
    maxLng += padLng;
  }

  const bbox = `${minLng.toFixed(5)},${minLat.toFixed(5)},${maxLng.toFixed(5)},${maxLat.toFixed(5)}`;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${encodeURIComponent(`${lat.toFixed(5)},${lng.toFixed(5)}`)}`;
}

export const TanitMapComponent = createComponentImplementation(MapApi, ({ props }) => {
  const markers = normalizeMarkers(props.markers);
  const [pickedIdx, setPickedIdx] = useState<number>(() => {
    if (props.selected) {
      const i = markers.findIndex((m) => m.label === props.selected);
      if (i >= 0) return i;
    }
    return 0;
  });

  const activeMarker = markers[pickedIdx] ?? markers[0];
  const centerLat =
    activeMarker?.lat ??
    props.center?.lat ??
    props.lat ??
    52.52;
  const centerLng =
    activeMarker?.lng ??
    (typeof props.center?.lng === "number" ? props.center.lng : props.center?.lon) ??
    (typeof props.lng === "number" ? props.lng : props.lon) ??
    13.405;
  const zoom = typeof props.zoom === "number" && Number.isFinite(props.zoom) ? props.zoom : 13;
  const height = Math.max(150, Math.min(440, typeof props.height === "number" ? props.height : 240));

  const embedSrc = osmEmbedUrl(centerLat, centerLng, zoom, markers);
  const openUrl = `https://www.openstreetmap.org/?mlat=${centerLat.toFixed(5)}&mlon=${centerLng.toFixed(5)}#map=${Math.round(zoom)}/${centerLat.toFixed(5)}/${centerLng.toFixed(5)}`;

  return (
    <div className="pm-a2ui-map overflow-hidden rounded-lg border border-slate-200/80 bg-white dark:border-slate-700/80 dark:bg-surface-dimmed">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 px-3 py-1.5 text-xs dark:border-slate-700/70">
        <div className="flex min-w-0 items-center gap-1.5 font-medium text-slate-800 dark:text-slate-100">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-blue-500 dark:text-blue-400" />
          <span className="truncate">{props.title || activeMarker?.label || "Map"}</span>
          <span className="shrink-0 font-mono text-[10px] text-slate-500 dark:text-slate-400">
            {centerLat.toFixed(4)}, {centerLng.toFixed(4)}
          </span>
        </div>
        <a
          href={openUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 text-[11px] text-blue-600 no-underline hover:underline dark:text-blue-400"
        >
          <span>OSM</span>
          <ExternalLinkIcon className="h-3 w-3" />
        </a>
      </div>

      <iframe
        title={props.title || "Map"}
        src={embedSrc}
        className="pm-a2ui-map-frame block w-full border-0"
        style={{ height: `${height}px` }}
        loading="lazy"
        referrerPolicy="no-referrer"
      />

      {markers.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 border-t border-slate-200/70 px-2.5 py-2 dark:border-slate-700/70">
          {markers.map((m, idx) => {
            const active = idx === pickedIdx;
            return (
              <button
                key={`${m.label}-${idx}`}
                type="button"
                onClick={() => {
                  setPickedIdx(idx);
                  const setter = (props as unknown as { setSelected?: (v: string) => void }).setSelected;
                  setter?.(m.label);
                }}
                className={
                  "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors " +
                  (active
                    ? "border-blue-500 bg-blue-500/15 font-medium text-blue-700 dark:border-blue-400 dark:text-blue-300"
                    : "border-slate-300/80 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-surface-dark/60 dark:text-slate-300 dark:hover:bg-surface-mute")
                }
                title={m.description || `${m.lat.toFixed(4)}, ${m.lng.toFixed(4)}`}
              >
                <span className="font-mono text-[10px] opacity-70">{idx + 1}</span>
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
});

// ── WeatherCard component ────────────────────────────────────────────────────

const ForecastItemSchema = z.object({
  day: z.string().optional(),
  label: z.string().optional(),
  condition: z.string().optional(),
  high: z.union([z.number(), z.string()]).optional(),
  low: z.union([z.number(), z.string()]).optional(),
  temp: z.union([z.number(), z.string()]).optional(),
});

const WeatherCardApi = {
  name: "WeatherCard",
  schema: z.object({
    location: z.string().optional(),
    city: z.string().optional(),
    temperature: z.union([z.number(), z.string()]).optional(),
    temp: z.union([z.number(), z.string()]).optional(),
    unit: z.string().optional(),
    condition: z.string().optional(),
    high: z.union([z.number(), z.string()]).optional(),
    low: z.union([z.number(), z.string()]).optional(),
    feelsLike: z.union([z.number(), z.string()]).optional(),
    humidity: z.union([z.number(), z.string()]).optional(),
    wind: z.union([z.number(), z.string()]).optional(),
    forecast: z.array(ForecastItemSchema).optional(),
  }),
};

function WeatherGlyph({ condition, className }: { condition?: string; className?: string }) {
  const c = (condition || "").toLowerCase();
  if (/thunder|storm|lightning/.test(c)) return <CloudLightning className={className} />;
  if (/snow|sleet|blizzard|flurr/.test(c)) return <CloudSnow className={className} />;
  if (/rain|drizzle|shower/.test(c)) return <CloudRain className={className} />;
  if (/fog|mist|haze/.test(c)) return <CloudFog className={className} />;
  if (/wind|breez|gust/.test(c)) return <Wind className={className} />;
  if (/partly|mostly sunny|scattered/.test(c)) return <CloudSun className={className} />;
  if (/cloud|overcast/.test(c)) return <Cloud className={className} />;
  return <Sun className={className} />;
}

function fmtTemp(val: number | string | undefined, unit: string): string | null {
  if (val == null || val === "") return null;
  if (typeof val === "number") return `${Math.round(val)}${unit}`;
  const s = String(val).trim();
  return /[°℃℉CF]$/i.test(s) ? s : `${s}${unit}`;
}

export const TanitWeatherCardComponent = createComponentImplementation(WeatherCardApi, ({ props }) => {
  const location = props.location || props.city || "Weather";
  const unit = props.unit || "°C";
  const rawTemp = props.temperature ?? props.temp;
  const mainTemp = fmtTemp(rawTemp, unit);
  const hi = fmtTemp(props.high, unit);
  const lo = fmtTemp(props.low, unit);
  const feels = fmtTemp(props.feelsLike, unit);
  const humidity =
    props.humidity != null && props.humidity !== ""
      ? typeof props.humidity === "number"
        ? `${Math.round(props.humidity)}%`
        : String(props.humidity)
      : null;
  const wind =
    props.wind != null && props.wind !== ""
      ? typeof props.wind === "number"
        ? `${props.wind} km/h`
        : String(props.wind)
      : null;
  const forecast = Array.isArray(props.forecast) ? props.forecast.slice(0, 7) : [];

  return (
    <div className="pm-a2ui-weather rounded-lg border border-slate-200/80 bg-gradient-to-br from-sky-50/90 via-white to-slate-50/80 p-3 text-slate-900 dark:border-slate-700/80 dark:from-slate-800/90 dark:via-surface-dimmed dark:to-surface-dark dark:text-slate-100">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-sky-500 dark:text-sky-400" />
            <span className="truncate">{location}</span>
          </div>
          {mainTemp ? (
            <div className="mt-1 text-3xl font-semibold tracking-tight tabular-nums leading-none">
              {mainTemp}
            </div>
          ) : null}
          {props.condition ? (
            <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">{props.condition}</div>
          ) : null}
        </div>
        <WeatherGlyph
          condition={props.condition}
          className="h-10 w-10 shrink-0 text-amber-500 dark:text-amber-400"
        />
      </div>

      {hi || lo || feels || humidity || wind ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200/70 pt-2 text-[11px] text-slate-600 dark:border-slate-700/70 dark:text-slate-300">
          {hi || lo ? (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Thermometer className="h-3 w-3 opacity-70" />
              {hi ? `H ${hi}` : ""}
              {hi && lo ? " · " : ""}
              {lo ? `L ${lo}` : ""}
            </span>
          ) : null}
          {feels ? <span className="tabular-nums">Feels {feels}</span> : null}
          {humidity ? (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Droplets className="h-3 w-3 text-sky-500 opacity-80" />
              {humidity}
            </span>
          ) : null}
          {wind ? (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Wind className="h-3 w-3 opacity-70" />
              {wind}
            </span>
          ) : null}
        </div>
      ) : null}

      {forecast.length > 0 ? (
        <div className="mt-2.5 grid grid-cols-3 gap-1.5 border-t border-slate-200/70 pt-2 sm:grid-cols-5 dark:border-slate-700/70">
          {forecast.map((f, i) => (
            <div
              key={`${f.day || f.label || i}-${i}`}
              className="flex flex-col items-center rounded-md bg-slate-100/70 px-1.5 py-1 text-center text-[11px] dark:bg-white/5"
            >
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {f.day || f.label || `D+${i + 1}`}
              </span>
              <WeatherGlyph
                condition={f.condition}
                className="my-0.5 h-4 w-4 text-sky-500 dark:text-sky-400"
              />
              <span className="tabular-nums text-[10px] text-slate-600 dark:text-slate-300">
                {fmtTemp(f.high ?? f.temp, unit) ?? ""}
                {f.low != null ? ` / ${fmtTemp(f.low, unit)}` : ""}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
});

// ── Svg component (sanitized inline SVG + CSS/SMIL animations) ───────────────

const SvgApi = {
  name: "Svg",
  schema: z.object({
    title: z.string().optional(),
    svg: z.string().optional(),
    code: z.string().optional(),
    content: z.string().optional(),
    css: z.string().optional(),
    caption: z.string().optional(),
    height: z.number().optional(),
    vars: z.record(z.union([z.string(), z.number()])).optional(),
  }),
};

const SVG_SANITIZE_CONFIG = {
  USE_PROFILES: { svg: true, svgFilters: true },
  ADD_TAGS: ["animate", "animateTransform", "animateMotion", "mpath", "set", "style"],
  ADD_ATTR: [
    "values",
    "dur",
    "repeatCount",
    "attributeName",
    "from",
    "to",
    "by",
    "keyTimes",
    "keySplines",
    "calcMode",
    "begin",
    "fill",
    "type",
    "path",
    "rotate",
    "viewBox",
    "preserveAspectRatio",
  ],
};

function sanitizeCssBlock(css: string): string {
  // Strip any closing style tag or @import url(...) to keep styling self-contained.
  return css
    .replace(/<\/style/gi, "")
    .replace(/@import\b[^;]*;?/gi, "");
}

export const TanitSvgComponent = createComponentImplementation(SvgApi, ({ props }) => {
  const [copied, setCopied] = useState(false);
  const rawSvg = (props.svg || props.code || props.content || "").trim();
  const safeSvg = useMemo(
    () => (rawSvg ? DOMPurify.sanitize(rawSvg, SVG_SANITIZE_CONFIG) : ""),
    [rawSvg],
  );
  const safeCss = useMemo(() => (props.css ? sanitizeCssBlock(props.css) : ""), [props.css]);

  const cssVars = useMemo(() => {
    const out: Record<string, string> = {};
    if (props.vars && typeof props.vars === "object") {
      for (const [k, v] of Object.entries(props.vars)) {
        const key = k.startsWith("--") ? k : `--${k}`;
        if (/^--[A-Za-z0-9_-]+$/.test(key)) out[key] = String(v);
      }
    }
    if (typeof props.height === "number" && Number.isFinite(props.height)) {
      out.maxHeight = `${Math.max(120, Math.min(640, props.height))}px`;
    }
    return out as CSSProperties;
  }, [props.vars, props.height]);

  if (!safeSvg) return null;

  return (
    <div className="pm-a2ui-svg overflow-hidden rounded-lg border border-slate-200/80 bg-white dark:border-slate-700/80 dark:bg-surface-dimmed">
      {props.title ? (
        <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 px-3 py-1.5 text-xs dark:border-slate-700/70">
          <div className="flex min-w-0 items-center gap-1.5 font-medium text-slate-800 dark:text-slate-100">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-violet-500 dark:text-violet-400" />
            <span className="truncate">{props.title}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              void copyTextToClipboard(rawSvg).then(() => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1400);
              });
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded border-0 bg-transparent px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-surface-mute dark:hover:text-slate-100"
            title="Copy SVG"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? "Copied" : "SVG"}</span>
          </button>
        </div>
      ) : null}

      {safeCss ? <style>{safeCss}</style> : null}
      <div
        className="pm-a2ui-svg-stage flex items-center justify-center overflow-auto p-3"
        style={cssVars}
        dangerouslySetInnerHTML={{ __html: safeSvg }}
      />

      {props.caption ? (
        <div className="border-t border-slate-200/70 px-3 py-1.5 text-[11px] text-slate-500 dark:border-slate-700/70 dark:text-slate-400">
          {props.caption}
        </div>
      ) : null}
    </div>
  );
});

// ── Html component (sandboxed HTML/CSS/JS micro-app iframe) ──────────────────

const HtmlApi = {
  name: "Html",
  schema: z.object({
    title: z.string().optional(),
    html: z.string().optional(),
    code: z.string().optional(),
    content: z.string().optional(),
    css: z.string().optional(),
    js: z.string().optional(),
    height: z.number().optional(),
  }),
};

function useDocumentDark(): boolean {
  const [dark, setDark] = useState(() =>
    typeof document !== "undefined" && document.documentElement.classList.contains("dark"),
  );
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const obs = new MutationObserver(() => setDark(root.classList.contains("dark")));
    obs.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return dark;
}

function buildSandboxedSrcDoc(html: string, css: string | undefined, js: string | undefined, dark: boolean): string {
  const bg = dark ? "#2a2a2a" : "#ffffff";
  const fg = dark ? "#e1e1e1" : "#323130";
  const border = dark ? "#3c3c3c" : "#e1dfdd";
  const baseStyle = `<style>
:root{color-scheme:${dark ? "dark" : "light"};--bg:${bg};--fg:${fg};--border:${border};}
*,*::before,*::after{box-sizing:border-box;}
html,body{margin:0;padding:8px;background:var(--bg);color:var(--fg);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:13px;line-height:1.45;}
canvas,svg{max-width:100%;}
button,input,select{font:inherit;}
</style>`;
  const extraCss = css ? `<style>${css.replace(/<\/style/gi, "")}</style>` : "";
  const extraJs = js ? `<script>${js.replace(/<\/script/gi, "<\\/script")}</script>` : "";

  if (/<!doctype\s+html|<html[\s>]/i.test(html)) {
    const inject = `${baseStyle}${extraCss}`;
    let doc = /<head[\s>]/i.test(html)
      ? html.replace(/<head([\s>])/i, `<head$1${inject}`)
      : `${inject}${html}`;
    if (extraJs) {
      doc = /<\/body>/i.test(doc) ? doc.replace(/<\/body>/i, `${extraJs}</body>`) : `${doc}${extraJs}`;
    }
    return doc;
  }

  return `<!doctype html><html class="${dark ? "dark" : ""}" lang="en"><head><meta charset="utf-8">${baseStyle}${extraCss}</head><body>${html}${extraJs}</body></html>`;
}

export const TanitHtmlComponent = createComponentImplementation(HtmlApi, ({ props }) => {
  const dark = useDocumentDark();
  const [reloadKey, setReloadKey] = useState(0);
  const [expanded, setExpanded] = useState(false);

  const rawHtml = (props.html || props.code || props.content || "").trim();
  const baseHeight = Math.max(160, Math.min(720, typeof props.height === "number" ? props.height : 340));
  const height = expanded ? Math.min(760, baseHeight + 240) : baseHeight;

  const srcDoc = useMemo(
    () => (rawHtml || props.js ? buildSandboxedSrcDoc(rawHtml, props.css, props.js, dark) : ""),
    [rawHtml, props.css, props.js, dark],
  );

  if (!PM_A2UI_HTML_ENABLED) {
    return (
      <div className="pm-a2ui-fallback">
        Interactive HTML widget disabled (`PM_A2UI_HTML_ENABLED = false`).
      </div>
    );
  }
  if (!srcDoc) return null;

  return (
    <div className="pm-a2ui-html overflow-hidden rounded-lg border border-slate-200/80 bg-white dark:border-slate-700/80 dark:bg-surface-dimmed">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 px-3 py-1.5 text-xs dark:border-slate-700/70">
        <div className="flex min-w-0 items-center gap-1.5 font-medium text-slate-800 dark:text-slate-100">
          <Code2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span className="truncate">{props.title || "Interactive App"}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="inline-flex cursor-pointer items-center rounded border-0 bg-transparent p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-surface-mute dark:hover:text-slate-100"
            title="Reload widget"
            aria-label="Reload widget"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex cursor-pointer items-center rounded border-0 bg-transparent p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-surface-mute dark:hover:text-slate-100"
            title={expanded ? "Compact height" : "Expand height"}
            aria-label={expanded ? "Compact height" : "Expand height"}
          >
            {expanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
          </button>
        </div>
      </div>

      <iframe
        key={reloadKey}
        title={props.title || "Interactive App"}
        sandbox="allow-scripts"
        srcDoc={srcDoc}
        className="block w-full border-0"
        style={{ height: `${height}px` }}
        referrerPolicy="no-referrer"
      />
    </div>
  );
});

// ── Extended Basic + Tanit catalogs (v0.9 and v1.0) ──────────────────────────

const TANIT_CUSTOM_COMPONENTS: ReactCatalogComponent[] = [
  TanitMapComponent,
  TanitWeatherCardComponent,
  TanitSvgComponent,
  TanitHtmlComponent,
];

export const tanitCatalogV09 = new Catalog<ReactCatalogComponent>(
  basicCatalogV09.id,
  "0.9",
  [...(basicCatalogV09.components.values() as Iterable<ReactCatalogComponent>), ...TANIT_CUSTOM_COMPONENTS],
  Array.from(basicCatalogV09.functions.values()),
);

export const tanitCatalogV1 = new Catalog<ReactCatalogComponent>(
  basicCatalogV1.id,
  "1.0",
  [...(basicCatalogV1.components.values() as Iterable<ReactCatalogComponent>), ...TANIT_CUSTOM_COMPONENTS],
  Array.from(basicCatalogV1.functions.values()),
);
