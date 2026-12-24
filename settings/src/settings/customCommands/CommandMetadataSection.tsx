import { useEffect, type ReactNode } from "react";
import { type Translation } from "@/i18n/I18nContext";
import { COMMAND_CURRENCIES, COMMAND_PRICING_KINDS } from "@pm/shared/command-constants";
import { COMMAND_PLATFORMS } from "@pm/shared/command-platforms";
import { COMMAND_REQUIREMENTS } from "@pm/shared/command-requirements";
import { COMMAND_TAGS } from "@pm/shared/command-tags";
import { newCommandUuid } from "@pm/shared/customCommands/helpers";
import {
  commandCurrencyLabel,
  commandPlatformLabel,
  commandPricingKind,
  commandRequirementLabel,
  commandTagLabel,
  isCommandPlatformEnabled,
  patchCommandPlatform,
  patchCommandPricing,
  setCommandPricingKind,
  toggleCommandRequirement,
  toggleCommandTag,
} from "@pm/shared/customCommands/metadata";
import { ExternalLink } from "@pm/shared/components/ExternalLink";
import type { CommandAuthor, CustomCommandItem } from "./types";
import { CheckRow, CollapsibleEditorSection, FieldRow, SelectField } from "./FormControls";

function metadataChipClass(active: boolean) {
  return `inline-flex h-7 cursor-pointer items-center rounded-full border px-3 text-xs transition-colors focus-visible:outline-none  ${
    active
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-background text-muted-foreground hover:border-primary/60 hover:bg-accent hover:text-accent-foreground"
  }`;
}

function MetadataPills<T extends string>({
  label,
  values,
  options,
  labelFor,
  onToggle,
}: {
  label: string;
  values: T[] | undefined;
  options: readonly T[];
  labelFor: (id: T) => string;
  onToggle: (id: T) => void;
}) {
  const selected = Array.isArray(values) ? values : [];
  return (
    <div className="pm-custom-field wide">
      <label>{label}</label>
      <div className="flex flex-wrap gap-1.5">
        {options.map((id) => {
          const active = selected.includes(id);
          return (
            <button
              key={id}
              type="button"
              className={metadataChipClass(active)}
              aria-pressed={active}
              onClick={() => onToggle(id)}
            >
              {labelFor(id)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ReadOnlyMetaRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="pm-custom-field wide pm-custom-meta-readonly">
      <label>{label}</label>
      <div className="pm-custom-meta-value">{children}</div>
    </div>
  );
}

function AuthorMetaValue({ author, noneLabel }: { author: CommandAuthor | undefined; noneLabel: string }) {
  const name = author?.name?.trim();
  const link = author?.link?.trim();
  if (!name && !link) return <span className="text-muted-foreground">{noneLabel}</span>;
  if (link) {
    return (
      <ExternalLink href={link} className="pm-custom-meta-link">
        {name || link}
      </ExternalLink>
    );
  }
  return <span>{name}</span>;
}

function SupportLinkMetaValue({ link, noneLabel }: { link: string | undefined; noneLabel: string }) {
  const value = link?.trim();
  if (!value) return <span className="text-muted-foreground">{noneLabel}</span>;
  return (
    <ExternalLink href={value} className="pm-custom-meta-link">
      {value}
    </ExternalLink>
  );
}

export function CommandMetadataSection({
  tr,
  item,
  onChange,
  settingsQuery = "",
}: {
  tr: Translation;
  item: CustomCommandItem;
  onChange: (patch: Partial<CustomCommandItem>) => void;
  settingsQuery?: string;
}) {
  const pricingKind = commandPricingKind(item.pricing);
  const isPaid = pricingKind === "paid";

  useEffect(() => {
    if (item.uuid?.trim()) return;
    onChange({ uuid: newCommandUuid() });
  }, [item.uuid]);

  return (
    <CollapsibleEditorSection
      title={tr.cmdSecMetadata}
      description={tr.cmdSecMetadataDesc}
      searchQuery={settingsQuery}
      searchTerms={[
        tr.cmdLblPricing, tr.cmdLblSupportedPlatforms, tr.cmdLblTags, tr.cmdLblRequirements,
        item.uuid, item.author?.name, item.author?.link, item.supportLink,
      ]}
    >
      <div className="pm-custom-field wide">
        <label>{tr.cmdLblPricing}</label>
        <div className="flex flex-wrap gap-1.5">
          {COMMAND_PRICING_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              className={metadataChipClass(pricingKind === kind)}
              aria-pressed={pricingKind === kind}
              onClick={() => onChange({ pricing: setCommandPricingKind(item.pricing, kind) })}
            >
              {kind === "free" ? tr.cmdOptPricingFree : tr.cmdOptPricingPaid}
            </button>
          ))}
        </div>
      </div>
      {isPaid ? (
        <>
          <FieldRow label={tr.cmdLblPrice}>
            <input
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              value={item.pricing?.amount ?? ""}
              placeholder="0.00"
              onChange={(event) => {
                const raw = event.currentTarget.value.trim();
                const amount = raw === "" ? undefined : Number(raw);
                onChange({
                  pricing: patchCommandPricing(item.pricing, {
                    amount: amount !== undefined && Number.isFinite(amount) ? amount : undefined,
                  }),
                });
              }}
            />
          </FieldRow>
          <FieldRow label={tr.cmdLblCurrency}>
            <SelectField
              value={item.pricing?.currency ?? COMMAND_CURRENCIES[0].id}
              options={COMMAND_CURRENCIES.map((currency) => ({
                value: currency.id,
                label: commandCurrencyLabel(tr, currency.id),
              }))}
              onChange={(currency) => onChange({
                pricing: patchCommandPricing(item.pricing, {
                  currency: currency as (typeof COMMAND_CURRENCIES)[number]["id"],
                }),
              })}
            />
          </FieldRow>
        </>
      ) : null}
      <FieldRow label={tr.cmdLblSupportedPlatforms} wide>
        <div className="flex flex-col gap-1">
          {COMMAND_PLATFORMS.map((platform) => (
            <CheckRow
              key={platform}
              label={commandPlatformLabel(tr, platform)}
              checked={isCommandPlatformEnabled(item.platforms, platform)}
              onChange={(enabled) => onChange({ platforms: patchCommandPlatform(item.platforms, platform, enabled) })}
            />
          ))}
        </div>
      </FieldRow>
      <MetadataPills
        label={tr.cmdLblTags}
        values={item.tags}
        options={COMMAND_TAGS}
        labelFor={(id) => commandTagLabel(tr, id)}
        onToggle={(id) => onChange({ tags: toggleCommandTag(item.tags, id) })}
      />
      <MetadataPills
        label={tr.cmdLblRequirements}
        values={item.requirements}
        options={COMMAND_REQUIREMENTS}
        labelFor={(id) => commandRequirementLabel(tr, id)}
        onToggle={(id) => onChange({ requirements: toggleCommandRequirement(item.requirements, id) })}
      />
      <hr className="pm-custom-meta-divider" />
      <ReadOnlyMetaRow label={tr.cmdLblUuid}>
        <code>{item.uuid?.trim() || tr.cmdMetaNone}</code>
      </ReadOnlyMetaRow>
      <ReadOnlyMetaRow label={tr.cmdLblAuthor}>
        <AuthorMetaValue author={item.author} noneLabel={tr.cmdMetaNone} />
      </ReadOnlyMetaRow>
      <ReadOnlyMetaRow label={tr.cmdLblSupportLink}>
        <SupportLinkMetaValue link={item.support_link} noneLabel={tr.cmdMetaNone} />
      </ReadOnlyMetaRow>
    </CollapsibleEditorSection>
  );
}
