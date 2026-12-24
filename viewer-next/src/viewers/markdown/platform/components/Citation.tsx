import React from "react";

export function Citation({
  citeKey,
  pages,
  suppressAuthor,
}: {
  citeKey: string;
  pages?: string;
  suppressAuthor?: boolean;
}) {
  const label = suppressAuthor ? citeKey : `@${citeKey}`;
  const suffix = pages ? `, ${pages}` : "";
  return (
    <cite className="pm-citation" data-cite={citeKey} data-pages={pages} data-suppress-author={suppressAuthor ? "true" : undefined}>
      [{label}{suffix}]
    </cite>
  );
}
