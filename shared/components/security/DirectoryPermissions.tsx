import { useMemo, useState } from "react";

import { useT } from "../../i18n/I18nContext";
import type { SandboxPathMode, SandboxUserPath } from "../../security/types";
import { Select, type SelectOption } from "../Select";

export interface DirectoryPermissionsProps {
  paths: SandboxUserPath[];
  busy?: boolean;
  onChange: (paths: SandboxUserPath[]) => void;
  onPickPath?: (kind: "file" | "folder") => Promise<string | undefined>;
}

export function DirectoryPermissions({
  paths,
  busy,
  onChange,
  onPickPath,
}: DirectoryPermissionsProps) {
  const tr = useT();
  const [newPath, setNewPath] = useState("");
  const [newMode, setNewMode] = useState<SandboxPathMode>("read-write");
  const modeOptions = useMemo<SelectOption[]>(() => [
    { value: "read", label: tr.dirPermModeRead },
    { value: "write", label: tr.dirPermModeWrite },
    { value: "read-write", label: tr.dirPermModeReadWrite },
    { value: "forbidden", label: tr.dirPermModeForbidden },
  ], [tr]);

  function addPath(p = newPath) {
    const trimmed = p.trim();
    if (!trimmed) return;
    if (paths.some((x) => x.path === trimmed)) return;
    onChange([...paths, { path: trimmed, mode: newMode }]);
    setNewPath("");
  }

  async function pickFolder() {
    const picked = await onPickPath?.("folder");
    if (picked) setNewPath(picked);
  }

  function removePath(path: string) {
    onChange(paths.filter((x) => x.path !== path));
  }

  function setMode(path: string, mode: SandboxPathMode) {
    onChange(paths.map((x) => x.path === path ? { ...x, mode } : x));
  }

  return (
    <div>
      <div className="pm-provider-card-head" style={{ marginBottom: 8 }}>
        <h2 className="pm-section-title" style={{ fontSize: 14, margin: 0 }}>
          {tr.dirPermTitle}
        </h2>
      </div>
      <p className="mb-2.5 text-xs text-slate-500 dark:text-slate-400">
        {tr.dirPermDesc}
      </p>

      {paths.length === 0 ? (
        <p className="mb-2.5 text-xs text-slate-500 dark:text-slate-400">{tr.dirPermEmpty}</p>
      ) : (
        <div className="mb-2.5 flex flex-col gap-1">
          {paths.map((p) => (
            <div key={p.path} className="grid grid-cols-[minmax(0,1fr)_8rem_auto] items-center gap-2 rounded-md border border-slate-200 bg-slate-50/70 p-1.5 dark:border-slate-700 dark:bg-slate-900/60">
              <code className="block min-w-0 truncate rounded bg-white px-2 py-1  text-slate-700 dark:bg-slate-950 dark:text-slate-200">{p.path}</code>
              <Select
                value={p.mode}
                disabled={busy}
                onChange={(next) => setMode(p.path, next as SandboxPathMode)}
                options={modeOptions}
                className="!w-32"
              />
              <button
                type="button"
                className="btn"
                disabled={busy}
                style={{ fontSize: 11, padding: "2px 8px", flexShrink: 0 }}
                onClick={() => removePath(p.path)}
                title={tr.dirPermRemoveTitle}
                aria-label={tr.dirPermRemoveTitle}
              >
                {tr.dirPermRemove}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)_8rem_auto] items-center gap-2">
        <div className="flex min-w-0 gap-2">
          <input
            type="text"
            className="min-h-8 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            value={newPath}
            onChange={(e) => setNewPath(e.currentTarget.value)}
            placeholder={tr.dirPermPlaceholder}
            disabled={busy}
            onKeyDown={(e) => { if (e.key === "Enter") addPath(); }}
          />
          {onPickPath ? (
            <button
              type="button"
              className="btn"
              disabled={busy}
              style={{ flexShrink: 0 }}
              onClick={() => void pickFolder()}
              title={tr.dirPermBrowseFolder}
            >
              {tr.dirPermBrowseFolder}
            </button>
          ) : null}
        </div>
        <Select
          value={newMode}
          disabled={busy}
          onChange={(next) => setNewMode(next as SandboxPathMode)}
          options={modeOptions}
          className="!w-32"
        />
        <button
          type="button"
          className="btn"
          disabled={busy || !newPath.trim()}
          style={{ flexShrink: 0 }}
          onClick={() => addPath()}
        >
          {tr.dirPermAdd}
        </button>
      </div>
    </div>
  );
}
