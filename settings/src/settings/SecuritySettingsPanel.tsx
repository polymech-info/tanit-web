import { GrantsPanel } from "@pm/shared/components/security/GrantsPanel";
import { DirectoryPermissions } from "@pm/shared/components/security/DirectoryPermissions";
import type { CapabilityGrant, SandboxUserPath, SecurityProfile } from "@pm/shared/security/types";

// ── SecuritySettingsPanel ─────────────────────────────────────────────────────

export interface SecuritySettingsPanelProps {
  profile: SecurityProfile;
  grants: CapabilityGrant[];
  sandboxPaths: SandboxUserPath[];
  busy?: boolean;
  error?: string;
  onProfileChange: (profile: SecurityProfile) => void;
  onRevoke: (grantId: string) => void | Promise<void>;
  onRevokeAll: () => void;
  /** Returns the export JSON as a string (or throws). Component handles the download. */
  onExport: () => Promise<string>;
  /** Receives the raw JSON string from the imported file. */
  onImport: (json: string, replace: boolean) => Promise<void>;
  onSandboxPathsChange: (paths: SandboxUserPath[]) => void;
  /** Native OS folder/file picker — wired from the host app. */
  onPickPath?: (kind: "file" | "folder") => Promise<string | undefined>;
}

export function SecuritySettingsPanel({
  profile,
  grants,
  sandboxPaths,
  busy,
  error,
  onProfileChange,
  onRevoke,
  onRevokeAll,
  onExport,
  onImport,
  onSandboxPathsChange,
  onPickPath,
}: SecuritySettingsPanelProps) {
  return (
    <div className="pm-settings-wrap pm-custom-panel">
      {error ? <p className="pm-error">{error}</p> : null}
      <GrantsPanel
        profile={profile}
        grants={grants}
        busy={busy}
        onProfileChange={onProfileChange}
        onRevoke={onRevoke}
        onRevokeAll={onRevokeAll}
        onExport={onExport}
        onImport={onImport}
      />
      <section className="pm-provider-card shrink-0">
        <DirectoryPermissions
          paths={sandboxPaths}
          busy={busy}
          onChange={onSandboxPathsChange}
          onPickPath={onPickPath}
        />
      </section>
    </div>
  );
}
