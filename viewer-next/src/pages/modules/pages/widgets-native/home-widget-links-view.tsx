import { ExternalLink, FileText, FolderOpen, Link2, SquareTerminal } from "lucide-react";

import {
  classifyHomeLink,
  linkCaption,
  normalizeHomeLinks,
  openHomeLink,
  type HomeLink,
  type HomeLinkKind,
} from "./home-widget-links-model";

interface Props {
  title?: string;
  links?: HomeLink[];
  isEditMode?: boolean;
}

export function HomeWidgetLinks({ title = "", links, isEditMode }: Props) {
  const rows = normalizeHomeLinks(links);

  return (
    <div className="flex flex-col gap-0.5 p-1">
      {isEditMode && title ? (
        <p className="px-1 pb-0.5 text-xs font-semibold uppercase tracking-wide text-neutral-500">
          {title}
        </p>
      ) : null}
      {rows.length === 0 ? (
        <p className="px-2 py-2 text-center text-sm text-neutral-400">
          Add links in the widget settings. Targets can be http(s), tanit://, a picked file or folder, or a variable.
        </p>
      ) : null}
      {rows.map((link) => (
        <LinkRow key={link.id} link={link} isEditMode={isEditMode} />
      ))}
    </div>
  );
}

function LinkRow({ link, isEditMode }: { link: HomeLink; isEditMode?: boolean }) {
  const href = link.href.trim();
  const kind = classifyHomeLink(href);

  return (
    <div className="flex items-center gap-4 rounded-lg border border-slate-300/55 bg-white/80 px-2 py-1.5 transition-colors hover:border-sky-300/60 hover:bg-slate-100/80 dark:border-white/12 dark:bg-white/[0.04] dark:hover:border-sky-300/35 dark:hover:bg-white/[0.07] mt-2">
      <LinkGlyph kind={kind} />
      <button
        type="button"
        disabled={isEditMode || !href}
        onClick={() => void openHomeLink(href, link.open)}
        className="min-w-0 flex-1 truncate text-left text-sm text-slate-900 focus-visible:outline-none disabled:cursor-default dark:text-slate-100"
        title={href || undefined}
      >
        {linkCaption(link)}
      </button>
    </div>
  );
}

function LinkGlyph({ kind }: { kind: HomeLinkKind }) {
  const className = "h-4 w-4 shrink-0 text-sky-600/75 dark:text-sky-300/75";
  if (kind === "web") return <ExternalLink className={className} />;
  if (kind === "browse") return <FolderOpen className="h-4 w-4 shrink-0 text-amber-500/80 dark:text-amber-300/75" />;
  if (kind === "app") return <SquareTerminal className={className} />;
  if (kind === "view" || kind === "open" || kind === "path") return <FileText className={className} />;
  return <Link2 className={className} />;
}
