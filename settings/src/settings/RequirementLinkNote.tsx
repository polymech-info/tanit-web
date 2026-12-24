import { ExternalLink } from "@pm/shared/components/ExternalLink";
import { WINFSP_DOWNLOAD_URL } from "@pm/shared/constants";

const TAILSCALE_DOWNLOAD_URL = "https://tailscale.com/download";

export function WinfspRequirementNote({
  text,
  linkLabel,
}: {
  text: string;
  linkLabel: string;
}) {
  return (
    <RequirementLinkNote text={text} href={WINFSP_DOWNLOAD_URL} linkLabel={linkLabel} />
  );
}

export function TailscaleRequirementNote({
  text,
  linkLabel,
}: {
  text: string;
  linkLabel: string;
}) {
  return (
    <RequirementLinkNote text={text} href={TAILSCALE_DOWNLOAD_URL} linkLabel={linkLabel} />
  );
}

function RequirementLinkNote({
  text,
  href,
  linkLabel,
}: {
  text: string;
  href: string;
  linkLabel: string;
}) {
  return (
    <p className="pm-grants-toolbar-hint m-0 w-full">
      <span>{text} </span>
      <ExternalLink href={href} className="pm-custom-meta-link">
        {linkLabel}
      </ExternalLink>
    </p>
  );
}