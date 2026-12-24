import { useEffect, useRef, useState, type CSSProperties } from "react";
import { FileText, FolderOpen, Plus, Trash2 } from "lucide-react";
import { VariableInputField } from "@pm/shared/customCommands/VariableBuilder";
import type { CommandVariableOption } from "@pm/shared/customCommands/types";
import { fetchCommandVariableOptions, type ProviderRpcCaller } from "@pm/shared/web/hostBridge";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { T } from "@/i18n";

import { HOME_LINK_OPEN_OPTIONS, normalizeHomeLinks, type HomeLink, type HomeLinkOpen } from "./home-widget-links-model";

const hrefStyle: CSSProperties = {
  width: "100%",
  height: 32,
  boxSizing: "border-box",
  border: 0,
  borderRadius: 0,
  background: "transparent",
  color: "var(--pm-cweb-control-fg, inherit)",
  padding: "0 28px 0 8px",
  fontSize: 12,
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  outline: "none",
  boxShadow: "none",
};

type PathPick = (kind: "file" | "folder") => Promise<string | undefined>;

function viewerHostRpc(): ProviderRpcCaller | null {
  const maybeWindow = window as Window & {
    pm?: { host?: { rpc?: ProviderRpcCaller } };
  };
  return typeof maybeWindow.pm?.host?.rpc === "function" ? maybeWindow.pm.host.rpc : null;
}

export function LinkListField({
  label,
  description,
  value,
  onChange,
  onPickPath,
}: {
  label: string;
  description?: string;
  value: unknown;
  onChange: (links: HomeLink[]) => void;
  onPickPath: PathPick;
}) {
  // Keep the list locally. A parent props echo can arrive with the previous
  // single row and would otherwise wipe every link except the one just edited.
  const [links, setLinks] = useState(() => normalizeHomeLinks(value));
  const linksRef = useRef(links);
  linksRef.current = links;
  const [variables, setVariables] = useState<CommandVariableOption[]>([]);

  useEffect(() => {
    const rpc = viewerHostRpc();
    if (!rpc) return;
    let cancelled = false;
    void fetchCommandVariableOptions(rpc).then((next) => {
      if (!cancelled) setVariables(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const commit = (next: HomeLink[]) => {
    linksRef.current = next;
    setLinks(next);
    onChange(next);
  };

  const update = (index: number, patch: Partial<HomeLink>) => {
    commit(linksRef.current.map((link, i) => (i === index ? { ...link, ...patch } : link)));
  };

  const pick = (index: number, kind: "file" | "folder") => {
    void onPickPath(kind).then((path) => {
      const href = path?.trim();
      if (href) update(index, { href });
    });
  };

  return (
    <div className="pm-home-links space-y-2">
      <Label className="text-xs font-medium text-slate-500 dark:text-slate-400">
        <T>{label}</T>
      </Label>
      <div className="space-y-2">
        {links.map((link, index) => (
          <div
            key={link.id}
            className={index > 0 ? "space-y-1.5 border-t border-[color:var(--pm-cweb-border,#343a41)] pt-2" : "space-y-1.5"}
          >
            <div className="flex items-center gap-1">
              <Input
                value={link.label}
                onChange={(event) => update(index, { label: event.target.value })}
                className="pm-prop-field h-8 flex-1 text-xs"
                placeholder="Label"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                title="Remove link"
                onClick={() => commit(linksRef.current.filter((_, i) => i !== index))}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="pm-home-link-target">
              <VariableInputField
                value={link.href}
                variables={variables}
                onChange={(href) => update(index, { href })}
                inputStyle={hrefStyle}
                placeholder="https://…   tanit://view/…   ${CONFIG_DIR}/file"
                title="Link target. Type ${ or / to insert a variable."
              />
              <button type="button" className="pm-home-link-pick" title="Pick file" onClick={() => pick(index, "file")}>
                <FileText className="h-3.5 w-3.5" />
              </button>
              <button type="button" className="pm-home-link-pick" title="Pick folder" onClick={() => pick(index, "folder")}>
                <FolderOpen className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-10 shrink-0 text-[11px] text-muted-foreground">Open</span>
              <Select
                value={link.open}
                onValueChange={(open) => update(index, { open: open as HomeLinkOpen })}
              >
                <SelectTrigger
                  className="pm-prop-field h-8 w-36 text-xs"
                  title="Where to open a file or folder. Web links open in the browser. tanit://browse stays in this window unless the target has ?instance=new."
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HOME_LINK_OPEN_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value} className="text-xs">
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        ))}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
        onClick={() => commit([...linksRef.current, { id: `link-${Date.now()}`, label: "", href: "", open: "app" }])}
      >
        <Plus className="mr-1 h-3 w-3" />
        <T>Add link</T>
      </Button>
      {description ? (
        <p className="text-[10px] text-slate-400 dark:text-slate-500">
          <T>{description}</T>
        </p>
      ) : null}
    </div>
  );
}
