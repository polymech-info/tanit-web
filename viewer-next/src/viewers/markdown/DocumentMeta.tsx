import type { DocumentFrontmatter } from "@/viewers/markdown/platform";
import { formatAuthors, formatFrontmatterValue } from "@/viewers/markdown/platform/frontmatter";

const META_FIELDS: Array<{ key: keyof DocumentFrontmatter; label: string }> = [
  { key: "language", label: "Language" },
  { key: "status", label: "Status" },
  { key: "template", label: "Template" },
  { key: "modified", label: "Modified" },
  { key: "bibliography", label: "Bibliography" },
  { key: "permissions", label: "Permissions" },
];

export function DocumentMeta({ frontmatter }: { frontmatter: DocumentFrontmatter }) {
  const title = typeof frontmatter.title === "string" ? frontmatter.title : undefined;
  const subtitle = typeof frontmatter.subtitle === "string" ? frontmatter.subtitle : undefined;
  const description = typeof frontmatter.description === "string" ? frontmatter.description : undefined;
  const authors =
    formatAuthors(frontmatter.authors) ?? (typeof frontmatter.author === "string" ? frontmatter.author : undefined);
  const date = typeof frontmatter.date === "string" ? frontmatter.date : undefined;
  const tags = Array.isArray(frontmatter.tags)
    ? frontmatter.tags.filter((tag): tag is string => typeof tag === "string")
    : typeof frontmatter.tags === "string"
      ? frontmatter.tags.split(/[,;]\s*/).filter(Boolean)
      : [];

  const details = META_FIELDS.map(({ key, label }) => {
    const value = formatFrontmatterValue(frontmatter[key]);
    return value ? { key, label, value } : null;
  }).filter((item): item is { key: keyof DocumentFrontmatter; label: string; value: string } => item !== null);

  if (!title && !subtitle && !description && !authors && !date && tags.length === 0 && details.length === 0) {
    return null;
  }

  return (
    <header className="pm-md-meta mb-4 border-b border-slate-200 pb-4 dark:border-border-faint">
      {title ? <h1 className="pm-md-meta__title">{title}</h1> : null}
      {subtitle ? <p className="pm-md-meta__subtitle">{subtitle}</p> : null}
      {description ? <p className="pm-md-meta__description">{description}</p> : null}
      {(authors || date) && (
        <div className="pm-md-meta__byline">
          {authors ? <span>{authors}</span> : null}
          {date ? <time dateTime={date}>{date}</time> : null}
        </div>
      )}
      {tags.length > 0 ? (
        <ul className="pm-md-meta__tags">
          {tags.map((tag) => (
            <li key={tag}>{tag}</li>
          ))}
        </ul>
      ) : null}
      {details.length > 0 ? (
        <dl className="pm-md-meta__details">
          {details.map(({ key, label, value }) => (
            <div key={String(key)} className="pm-md-meta__detail">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </header>
  );
}
