import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { buildIconPickerView, type IconPickerSection } from "../tablerIcons/iconCatalog";
import { fetchTablerFilledSvg } from "../tablerIcons/iconSvg";
import { useT } from "../i18n/I18nContext";
import { Select } from "../components/Select";
import { VariableInputField, VariableTextField } from "../components/VariableFields";
import { loadCommandPickerCatalog, type CommandPickerCatalog, type CommandPickerOption } from "./commandCatalog";
import { argsText, fromArgsText } from "./helpers";
import type { CustomCommandItem, TablerIconOption } from "./types";
import {
  ManifestParamFields,
  applyManifestParamPatch,
  manifestValuesFromCommand,
} from "../xblox/ManifestParamFields";
import {
  XBLOX_SCRIPT_COMMAND,
  XBLOX_SCRIPT_RUN_ARGS,
  isXbloxScriptCommand,
  setXbloxScriptPath,
  xbloxScriptPath,
} from "./cliArgs";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "../components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";

type FieldShellProps = {
  label: string;
  description?: string;
  children: ReactNode;
};

function FieldShell({ label, description, children }: FieldShellProps) {
  return (
    <div className="space-y-2">
      <label className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</label>
      {children}
      {description ? <p className="text-[10px] text-slate-400 dark:text-slate-500">{description}</p> : null}
    </div>
  );
}


function iconLabel(name: string) {
  return name.replace(/-/g, " ");
}

export function useCommandPickerCatalog(): CommandPickerCatalog | null {
  const [catalog, setCatalog] = useState<CommandPickerCatalog | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadCommandPickerCatalog().then((next) => {
      if (!cancelled) setCatalog(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return catalog;
}

export function CommandPickerField({
  value,
  onChange,
  label = "Command",
  description,
  catalog,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  description?: string;
  catalog?: CommandPickerCatalog | null;
}) {
  const loadedCatalog = useCommandPickerCatalog();
  const resolvedCatalog = catalog ?? loadedCatalog;
  const [open, setOpen] = useState(false);
  const options = resolvedCatalog?.options ?? [];

  // Group by kind for display
  const groups = useMemo(() => {
    const map = new Map<string, CommandPickerOption[]>();
    for (const opt of options) {
      const list = map.get(opt.kind) ?? [];
      list.push(opt);
      map.set(opt.kind, list);
    }
    return map;
  }, [options]);

  const selectedLabel = useMemo(() => {
    if (!value) return null;
    const found = options.find((o) => o.id === value);
    return found ? (found.label || found.id) : value;
  }, [options, value]);

  return (
    <FieldShell label={label} description={description}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            role="combobox"
            aria-expanded={open}
            className="flex h-9 w-full items-center justify-between gap-2 overflow-hidden rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none transition-colors hover:bg-accent hover:text-accent-foreground "
          >
            <span className="min-w-0 flex-1 truncate text-left">
              {selectedLabel ?? <span className="text-muted-foreground">No command assigned</span>}
            </span>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="w-[var(--radix-popover-trigger-width)] min-w-[280px] max-w-[min(480px,calc(100vw-32px))] border-white/10 p-0 shadow-xl"
          style={{ maxWidth: "min(480px, var(--radix-popper-available-width, calc(100vw - 32px)))" }}
          align="start"
          avoidCollisions
          collisionPadding={16}
        >
          <Command>
            <CommandInput placeholder="Search commands…" className="h-9 text-sm" />
            <CommandList className="max-h-[600px]">
              <CommandEmpty className="py-4 text-center text-xs text-muted-foreground">
                No commands found.
              </CommandEmpty>
              <CommandItem
                value="__none__"
                onSelect={() => { onChange(""); setOpen(false); }}
                className="text-sm text-muted-foreground"
              >
                <Check className={`mr-2 h-3.5 w-3.5 shrink-0 ${!value ? "opacity-100" : "opacity-0"}`} />
                No command assigned
              </CommandItem>
              {Array.from<[string, CommandPickerOption[]]>(groups.entries()).map(([kind, items]) => (
                <CommandGroup key={kind} heading={kind}>
                  {items.map((opt: CommandPickerOption) => (
                    <CommandItem
                      key={opt.id}
                      value={`${opt.label} ${opt.id} ${opt.kind}`}
                      disabled={opt.available === false}
                      onSelect={() => { onChange(opt.id); setOpen(false); }}
                      className="text-sm"
                    >
                      <Check className={`mr-2 h-3.5 w-3.5 shrink-0 ${value === opt.id ? "opacity-100" : "opacity-0"}`} />
                      <span className="min-w-0 truncate">{opt.label || opt.id}</span>
                      {opt.available === false && (
                        <span className="ml-auto shrink-0 text-[10px] text-muted-foreground/60">unavailable</span>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </FieldShell>
  );
}

type CommandKindOption = {
  id: string;
  label: string;
  available?: boolean;
  group?: string;
  description?: string;
};

/**
 * Searchable grouped picker for a single command kind (cli / app / ribbon / custom).
 * Groups by opt.group when present; shows description as secondary text; marks
 * unavailable entries; AND/OR search mirrors AddressPicker behaviour.
 */
function CommandKindPicker({
  value,
  onChange,
  options,
  placeholder = "Select…",
  noneLabel = "None",
}: {
  value: string;
  onChange: (value: string) => void;
  options: CommandKindOption[];
  placeholder?: string;
  noneLabel?: string;
}) {
  const [open, setOpen] = useState(false);

  const selectedLabel = useMemo(
    () => options.find((o) => o.id === value)?.label ?? (value || null),
    [options, value],
  );

  // Group by opt.group; ungrouped items go into "" bucket
  const groups = useMemo(() => {
    const map = new Map<string, CommandKindOption[]>();
    for (const opt of options) {
      const key = opt.group ?? "";
      const list = map.get(key) ?? [];
      list.push(opt);
      map.set(key, list);
    }
    return map;
  }, [options]);

  // AND / OR search matching same as AddressPicker
  const commandFilter = (itemValue: string, search: string): number => {
    const hay = itemValue.toLowerCase();
    const q = search.trim().toLowerCase();
    if (!q) return 1;
    const orGroups = q.split("|").map((s) => s.trim()).filter(Boolean);
    return orGroups.some((g) =>
      g.split(" ").filter(Boolean).every((term) => hay.includes(term)),
    ) ? 1 : 0;
  };

  const hasGroups = groups.size > 1 || (groups.size === 1 && !groups.has(""));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          className="flex h-9 w-full items-center justify-between gap-2 overflow-hidden rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none transition-colors hover:bg-accent hover:text-accent-foreground "
        >
          <span className="min-w-0 flex-1 truncate text-left">
            {selectedLabel ?? <span className="text-muted-foreground">{placeholder}</span>}
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[var(--radix-popover-trigger-width)] min-w-[300px] max-w-[min(520px,calc(100vw-32px))] border-white/10 p-0 shadow-xl"
        style={{ maxWidth: "min(520px, var(--radix-popper-available-width, calc(100vw - 32px)))" }}
        align="start"
        avoidCollisions
        collisionPadding={16}
      >
        <Command filter={commandFilter}>
          <CommandInput placeholder="Search…" className="h-9 text-sm" />
          <CommandList className="max-h-[600px]">
            <CommandEmpty className="py-4 text-center text-xs text-muted-foreground">
              No commands found.
            </CommandEmpty>

            {/* None / clear option */}
            <CommandItem
              value={`__none__ ${noneLabel}`}
              onSelect={() => { onChange(""); setOpen(false); }}
              className="text-sm text-muted-foreground"
            >
              <Check className={`mr-2 h-3.5 w-3.5 shrink-0 ${!value ? "opacity-100" : "opacity-0"}`} />
              {noneLabel}
            </CommandItem>

            {hasGroups
              ? Array.from<[string, CommandKindOption[]]>(groups.entries()).map(([groupKey, items]) => (
                  <CommandGroup key={groupKey} heading={groupKey || undefined}>
                    {items.map((opt) => (
                      <CommandKindItem key={opt.id} opt={opt} value={value} onChange={onChange} onClose={() => setOpen(false)} />
                    ))}
                  </CommandGroup>
                ))
              : (groups.get("") ?? []).map((opt: CommandKindOption) => (
                  <CommandKindItem key={opt.id} opt={opt} value={value} onChange={onChange} onClose={() => setOpen(false)} />
                ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function CommandKindItem({
  opt,
  value,
  onChange,
  onClose,
}: {
  opt: CommandKindOption;
  value: string;
  onChange: (v: string) => void;
  onClose: () => void;
}) {
  return (
    <CommandItem
      value={`${opt.label} ${opt.id} ${opt.group ?? ""} ${opt.description ?? ""}`}
      disabled={opt.available === false}
      onSelect={() => { onChange(opt.id); onClose(); }}
      className="text-sm flex items-start gap-2"
    >
      <Check className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${value === opt.id ? "opacity-100" : "opacity-0"}`} />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{opt.label || opt.id}</span>
        {opt.description ? (
          <span className="block truncate text-[10px] text-muted-foreground/70">{opt.description}</span>
        ) : null}
      </span>
      {opt.available === false && (
        <span className="shrink-0 text-[10px] text-muted-foreground/50 self-center">unavailable</span>
      )}
    </CommandItem>
  );
}

function TablerIconPreview({ icon, tint }: { icon?: TablerIconOption; tint?: string }) {
  const [svg, setSvg] = useState(icon?.svg || "");

  useEffect(() => {
    if (icon?.svg) {
      setSvg(icon.svg);
      return;
    }
    if (!icon?.name) {
      setSvg("");
      return;
    }
    let cancelled = false;
    void fetchTablerFilledSvg(icon.name).then((loaded) => {
      if (!cancelled) setSvg(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [icon?.name, icon?.svg]);

  if (svg) {
    return (
      <span
        className="inline-flex h-6 w-6 items-center justify-center rounded [&>svg]:h-4 [&>svg]:w-4"
        style={{ color: tint || "currentColor" }}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    );
  }

  return (
    <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-muted text-[10px] font-semibold">
      {(icon?.name || "?").slice(0, 2).toUpperCase()}
    </span>
  );
}

function TablerIconPicker({
  value,
  onChange,
  tint,
  icons,
  noTextField,
}: {
  value: string;
  onChange: (value: string) => void;
  tint?: string;
  icons?: TablerIconOption[];
  noTextField?: boolean;
}) {
  const loadedCatalog = useCommandPickerCatalog();
  const resolvedIcons = icons ?? loadedCatalog?.tablerIcons ?? [];
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const popoverBodyRef = useRef<HTMLDivElement>(null);
  const byName = useMemo(() => new Map(resolvedIcons.map((icon) => [icon.name, icon])), [resolvedIcons]);
  const selected = byName.get(value) || (value ? { name: value, svg: "" } : undefined);
  const view = useMemo(() => buildIconPickerView(resolvedIcons, query, pageIndex), [resolvedIcons, query, pageIndex]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setPageIndex(0);
    }
  }, [open]);

  useEffect(() => {
    popoverBodyRef.current?.scrollTo({ top: 0 });
  }, [pageIndex, query, open]);

  function closePicker() {
    setOpen(false);
  }

  return (
    <div className="pm-icon-picker">
      <div className="pm-icon-picker-anchor">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              className="pm-icon-picker-button"
              type="button"
              title={value ? iconLabel(value) : "Choose icon"}
              aria-label="Choose icon"
            >
              <TablerIconPreview icon={selected} tint={tint} />
            </button>
          </PopoverTrigger>
          <PopoverContent
            className="pm-icon-popover pm-icon-popover--centered"
            align="center"
            side="bottom"
            sideOffset={8}
            collisionPadding={12}
            onEscapeKeyDown={(e: KeyboardEvent) => {
              e.preventDefault();
              closePicker();
            }}
          >
            <div ref={popoverBodyRef} className="pm-icon-popover-body">
              <input
                className="pm-icon-search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPageIndex(0);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    closePicker();
                  }
                }}
                placeholder="Search icons..."
                autoFocus
              />
              <div className="pm-icon-groups">
                {view.sections.map((group: IconPickerSection) => (
                  <section key={group.id} className="pm-icon-group">
                    {group.label ? <h4>{group.label}</h4> : null}
                    <div className="pm-icon-grid">
                      {group.names.map((name: string) => {
                        const icon = byName.get(name);
                        return (
                          <button
                            key={name}
                            className={`pm-icon-choice ${value === name ? "active" : ""}`}
                            type="button"
                            title={iconLabel(name)}
                            onClick={() => {
                              onChange(name);
                              closePicker();
                            }}
                          >
                            <TablerIconPreview icon={icon} tint={tint} />
                            <span>{iconLabel(name)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ))}
                {!view.sections.some((group: IconPickerSection) => group.names.length)
                  ? <div className="pm-icon-empty">No icons found</div>
                  : null}
              </div>
              {view.pageCount > 1 ? (
                <div className="pm-icon-pager">
                  <button
                    className="pm-icon-pager-btn"
                    type="button"
                    disabled={view.pageIndex <= 0}
                    onClick={() => setPageIndex((p: number) => Math.max(0, p - 1))}
                  >
                    ‹
                  </button>
                  <span className="pm-icon-pager-label">
                    Page {view.pageIndex + 1} / {view.pageCount}
                  </span>
                  <button
                    className="pm-icon-pager-btn"
                    type="button"
                    disabled={view.pageIndex >= view.pageCount - 1}
                    onClick={() => setPageIndex((p: number) => Math.min(view.pageCount - 1, p + 1))}
                  >
                    ›
                  </button>
                </div>
              ) : null}
            </div>
          </PopoverContent>
        </Popover>
      </div>
      {!noTextField && (
        <VariableInputField
          className="pm-command-input"
          value={value || ""}
          onChange={onChange}
          placeholder="settings"
        />
      )}
    </div>
  );
}

export function TablerIconPickerField({
  value,
  onChange,
  label = "Tabler Icon",
  description,
  tint,
  icons,
  noTextField,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  description?: string;
  tint?: string;
  icons?: TablerIconOption[];
  noTextField?: boolean;
}) {
  return (
    <FieldShell label={label} description={description}>
      <TablerIconPicker value={value} onChange={onChange} tint={tint} icons={icons} noTextField={noTextField} />
    </FieldShell>
  );
}

export function CommandAppearanceField({
  icon,
  tint,
  tooltip,
  onChange,
  icons,
}: {
  icon: string;
  tint: string;
  tooltip: string;
  onChange: (patch: { icon?: string; tint?: string; tooltip?: string }) => void;
  icons?: TablerIconOption[];
}) {
  const tr = useT();
  return (
    <section className="pm-custom-section one-col">
      <div className="pm-custom-section-head">
        <h4>{tr.cmdSecAppearance}</h4>
        <p>{tr.cmdSecAppearanceDesc}</p>
      </div>
      <div className="pm-custom-grid">
        <div className="pm-custom-field wide">
          <label>{tr.iconRowLabel}</label>
          <div>
            <TablerIconPicker value={icon || ""} tint={tint} icons={icons} onChange={(nextIcon) => onChange({ icon: nextIcon })} noTextField />
          </div>
        </div>
        <div className="pm-custom-field wide">
          <label>{tr.colorRowLabel}</label>
          <div>
            <div className="pm-color-picker">
              <div className="pm-color-picker-row">
                <input
                  className="pm-native-color"
                  type="color"
                  value={/^#[0-9a-f]{6}$/i.test(tint || "") ? tint : "#7F33F0"}
                  onChange={(event) => onChange({ tint: event.target.value.toUpperCase() })}
                />
                <VariableInputField className="pm-command-input" value={tint || ""} onChange={(next) => onChange({ tint: next })} placeholder="#7F33F0" />
              </div>
              <div className="pm-color-presets">
                <button className={`pm-color-clear ${!tint ? "active" : ""}`} type="button" onClick={() => onChange({ tint: "" })}>Auto</button>
                {["#7F33F0", "#3B82F6", "#22C55E", "#F59E0B", "#EF4444"].map((color) => (
                  <button
                    key={color}
                    className={`pm-color-chip ${(tint || "").toUpperCase() === color ? "active" : ""}`}
                    type="button"
                    title={color}
                    style={{ backgroundColor: color }}
                    onClick={() => onChange({ tint: color })}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className="pm-custom-field wide">
          <label>{tr.cmdLblTooltip}</label>
          <VariableInputField className="pm-command-input" value={tooltip || ""} onChange={(next) => onChange({ tooltip: next })} />
        </div>
      </div>
    </section>
  );
}

function actionKind(item: CustomCommandItem): string {
  const metadataKind = (item as CustomCommandItem & { actionKind?: string }).actionKind;
  if (metadataKind) return metadataKind;
  if (item.externalCommand) return "external";
  if (item.id) return "custom";
  if (isXbloxScriptCommand(item)) return "xblox";
  if (item.cliCommand) return "cli";
  if (item.appCommand) return "app";
  if (item.ribbonCommand) return "launcher";
  if (item.cliCommand && item.showInLauncher) return "launcher";
  if (item.url) return "url";
  if (item.path) return "path";
  return "none";
}

function patchActionKind(item: CustomCommandItem, kind: string): CustomCommandItem {
  const next: CustomCommandItem & { actionKind?: string } = { ...item, actionKind: kind };
  delete next.id;
  delete next.externalCommand;
  delete next.cliCommand;
  delete next.appCommand;
  delete next.ribbonCommand;
  delete next.url;
  delete next.path;
  if (kind === "external") next.externalCommand = { mode: "argv", command: "", args: [], cwd: "" };
  if (kind === "custom") next.id = "";
  if (kind === "xblox") {
    next.cliCommand = XBLOX_SCRIPT_COMMAND;
    next.args = [...XBLOX_SCRIPT_RUN_ARGS, ""];
  }
  if (kind === "cli") next.cliCommand = "";
  if (kind === "app") next.appCommand = "";
  if (kind === "launcher") {
    next.cliCommand = "";
    next.showInLauncher = true;
  }
  if (kind === "url") next.url = "";
  if (kind === "path") next.path = "";
  return next;
}

export function CommandRunnerField({
  value,
  onChange,
  onPickPath,
}: {
  value: CustomCommandItem;
  onChange: (value: CustomCommandItem) => void;
  onPickPath?: (kind: "file" | "folder") => Promise<string | undefined>;
}) {
  const tr = useT();
  const catalog = useCommandPickerCatalog();
  const kind = actionKind(value || {});
  const external = value.externalCommand || {};
  const xbloxPath = xbloxScriptPath(value.args);
  const selectedApp = kind === "app"
    ? catalog?.appCommands.find((command) => command.id === value.appCommand)
    : undefined;
  const appParams = selectedApp?.params;
  const patch = (next: Partial<CustomCommandItem>) => onChange({ ...value, ...next });
  const patchExternal = (next: Partial<NonNullable<CustomCommandItem["externalCommand"]>>) =>
    patch({ externalCommand: { ...external, ...next } });
  const pickPath = async (pickKind: "file" | "folder", apply: (path: string) => void) => {
    if (!onPickPath) return;
    const picked = await onPickPath(pickKind);
    if (picked) apply(picked);
  };

  return (
    <section className="pm-custom-section">
      <div className="pm-custom-section-head">
        <h4>{tr.cmdSecAction}</h4>
        <p>{tr.cmdSecActionDesc}</p>
      </div>
      <div className="pm-custom-grid">
        <div className="pm-custom-field">
          <label>{tr.cmdLblKind}</label>
          <Select
            value={kind}
            onChange={(next) => onChange(patchActionKind(value || {}, next))}
            options={[
              { value: "none", label: tr.cmdOptKindNone },
              { value: "custom", label: tr.cmdOptKindCustom },
              { value: "app", label: tr.cmdOptKindApp },
              // { value: "cli", label: tr.cmdOptKindCli },
              { value: "xblox", label: tr.cmdOptKindXblox },
              { value: "launcher", label: tr.cmdOptKindLauncher },
              { value: "external", label: tr.cmdOptKindExternal },
              { value: "url", label: tr.cmdOptKindUrl },
              { value: "path", label: tr.cmdOptKindPath },
            ]}
          />
        </div>
        {kind === "external" ? (
          <>
            <div className="pm-custom-field">
              <label>{tr.cmdLblMode}</label>
              <Select
                value={external.mode || "argv"}
                onChange={(next) => patchExternal({ mode: next as "argv" | "shell" })}
                options={[
                  { value: "argv", label: tr.cmdOptModeArgv },
                  { value: "shell", label: tr.cmdOptModeShell },
                ]}
              />
            </div>
            {(external.mode || "argv") === "shell" ? (
              <div className="pm-custom-field wide">
                <label>{tr.cmdOptModeShell}</label>
                <textarea className="pm-command-textarea" value={external.shellLine || ""} onChange={(event) => patchExternal({ shellLine: event.target.value })} />
              </div>
            ) : (
              <>
                <div className="pm-custom-field wide">
                  <label>{tr.cmdLblExternalCommand}</label>
                  <div className="pm-command-stack">
                    <VariableInputField className="pm-command-input" value={external.command || ""} onChange={(command) => patchExternal({ command })} />
                    {onPickPath ? (
                      <button className="btn" type="button" onClick={() => void pickPath("file", (command) => patchExternal({ command }))}>
                        {tr.cmdBtnPickFile}
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="pm-custom-field wide">
                  <label>{tr.cmdLblArgs}</label>
                  <VariableTextField className="pm-command-textarea" value={argsText(external.args)} onChange={(value) => patchExternal({ args: fromArgsText(value) })} />
                </div>
              </>
            )}
            <div className="pm-custom-field wide">
              <label>{tr.cmdLblCwd}</label>
              <div className="pm-command-stack">
                <VariableInputField className="pm-command-input" value={external.cwd || ""} onChange={(cwd) => patchExternal({ cwd })} />
                {onPickPath ? (
                  <button className="btn" type="button" onClick={() => void pickPath("folder", (cwd) => patchExternal({ cwd }))}>
                    {tr.cmdBtnPickFolder}
                  </button>
                ) : null}
              </div>
            </div>
          </>
        ) : null}
        {kind === "custom" || kind === "app" || kind === "launcher" ? (
          <>
            <div className="pm-custom-field wide">
              <label>{kind === "custom" ? tr.cmdLblCustomCommand : kind === "app" ? tr.cmdLblAppCommand : tr.cmdLblLauncherCommand}</label>
              <CommandKindPicker
                value={kind === "custom" ? value.id || "" : kind === "app" ? value.appCommand || "" : value.cliCommand || value.ribbonCommand || ""}
                onChange={(next) => patch(
                  kind === "custom"
                    ? { id: next }
                    : kind === "app"
                      ? { appCommand: next }
                      : { cliCommand: next, ribbonCommand: undefined, showInLauncher: true },
                )}
                noneLabel={tr.cmdOptKindNone}
                options={(
                  (kind === "custom" ? catalog?.customCommands : kind === "app" ? catalog?.appCommands : catalog?.cliCommands) ?? []
                ).map((command) => ({
                  id: command.id,
                  label: command.label || command.id,
                  available: command.available,
                  group: command.group,
                  description: "action" in command ? command.action : ("description" in command ? command.description : undefined),
                }))}
              />
            </div>
            {kind === "app" && appParams?.length ? (
              <ManifestParamFields
                params={appParams}
                values={manifestValuesFromCommand(value, appParams)}
                variableOptions={catalog?.variableOptions}
                onPickPath={onPickPath}
                onPatch={(next) => patch(applyManifestParamPatch(value, appParams, next))}
              />
            ) : (
              <div className="pm-custom-field wide">
                <label>{tr.cmdLblArgs}</label>
                <textarea className="pm-command-textarea" value={argsText(value.args)} onChange={(event) => patch({ args: fromArgsText(event.target.value) })} />
              </div>
            )}
          </>
        ) : null}
        {kind === "xblox" ? (
          <>
            <div className="pm-custom-field wide">
              <label>{tr.cmdLblXbloxFile}</label>
              <div className="pm-command-stack">
                <VariableInputField
                  className="pm-command-input"
                  value={xbloxPath}
                  onChange={(path) => patch({ cliCommand: XBLOX_SCRIPT_COMMAND, args: setXbloxScriptPath(value.args, path) })}
                  placeholder="path/to/script.xblox"
                />
                {onPickPath ? (
                  <button className="btn" type="button" onClick={() => void pickPath("file", (path) => patch({ cliCommand: XBLOX_SCRIPT_COMMAND, args: setXbloxScriptPath(value.args, path) }))}>
                    {tr.cmdBtnPickFile}
                  </button>
                ) : null}
              </div>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">{tr.cmdHelpXbloxRun}</p>
            </div>
            <div className="pm-custom-field wide">
              <label>{tr.cmdLblArgs}</label>
              <VariableTextField
                className="pm-command-textarea"
                value={argsText((value.args || []).slice(3))}
                onChange={(args) => patch({ cliCommand: XBLOX_SCRIPT_COMMAND, args: [...XBLOX_SCRIPT_RUN_ARGS, xbloxPath, ...fromArgsText(args)] })}
                placeholder={tr.cmdPhXbloxArgs}
              />
              <p className="text-[10px] text-slate-400 dark:text-slate-500">{tr.cmdHelpXbloxArgs}</p>
            </div>
          </>
        ) : null}
        {kind === "url" ? (
          <div className="pm-custom-field wide">
            <label>URL</label>
            <VariableInputField className="pm-command-input" value={value.url || ""} onChange={(url) => patch({ url })} />
          </div>
        ) : null}
        {kind === "path" ? (
          <div className="pm-custom-field wide">
            <label>{tr.cmdOptKindPath}</label>
            <VariableInputField className="pm-command-input" value={value.path || ""} onChange={(path) => patch({ path })} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
