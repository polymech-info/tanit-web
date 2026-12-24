import { useEffect, useState } from "react";

import { fetchTablerFilledSvg } from "@pm/shared/tablerIcons/iconSvg";

export function CommandTablerIcon({
  name,
  tint,
  fallback,
}: {
  name?: string;
  tint?: string;
  fallback: string;
}) {
  const iconName = String(name || "").trim();
  const [svg, setSvg] = useState("");

  useEffect(() => {
    if (!iconName) {
      setSvg("");
      return;
    }
    let active = true;
    void fetchTablerFilledSvg(iconName).then((next) => {
      if (active) setSvg(next);
    });
    return () => {
      active = false;
    };
  }, [iconName]);

  if (svg) {
    return (
      <span
        className="pm-inject-icon"
        style={tint ? { color: tint } : undefined}
        dangerouslySetInnerHTML={{ __html: svg }}
        aria-hidden
      />
    );
  }

  const letter = (fallback.trim()[0] || "?").toUpperCase();
  return (
    <span className="pm-inject-letter" style={tint ? { color: tint } : undefined} aria-hidden>
      {letter}
    </span>
  );
}
