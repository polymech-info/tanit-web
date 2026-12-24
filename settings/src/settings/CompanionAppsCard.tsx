import { ExternalLink } from "@pm/shared/components/ExternalLink";
import { companionAppLinks, type CompanionAppId } from "@pm/shared/constants";
import { useT } from "@pm/shared/i18n/I18nContext";

const COPY: Record<
  CompanionAppId,
  { title: "companionChromeTitle" | "companionWinfspTitle" | "companionAndroidTitle"; help: "companionChromeHelp" | "companionWinfspHelp" | "companionAndroidHelp"; link: "companionChromeLink" | "companionWinfspLink" | "companionAndroidLink" }
> = {
  chrome: { title: "companionChromeTitle", help: "companionChromeHelp", link: "companionChromeLink" },
  winfsp: { title: "companionWinfspTitle", help: "companionWinfspHelp", link: "companionWinfspLink" },
  android: { title: "companionAndroidTitle", help: "companionAndroidHelp", link: "companionAndroidLink" },
};

export function CompanionAppsCard() {
  const tr = useT();
  const links = companionAppLinks();
  if (links.length === 0) return null;

  return (
    <section className="pm-provider-card" style={{ marginTop: 12 }}>
      <h3 className="m-0 text-[13px] font-semibold text-zinc-800 dark:text-zinc-100">
        {tr.companionAppsTitle}
      </h3>
      <p className="pm-row-help">{tr.companionAppsHelp}</p>
      <div className="mt-3 grid gap-3">
        {links.map((item) => {
          const copy = COPY[item.id];
          return (
            <div key={item.id} className="grid gap-1">
              <div className="text-[12px] font-medium text-zinc-700 dark:text-zinc-200">{tr[copy.title]}</div>
              <p className="pm-row-help m-0">{tr[copy.help]}</p>
              <ExternalLink href={item.url} className="pm-custom-meta-link">
                {tr[copy.link]}
              </ExternalLink>
            </div>
          );
        })}
      </div>
    </section>
  );
}
