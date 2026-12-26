import { Checkbox } from "@/components/ui/checkbox";
import type { Translation } from "@pm/shared/i18n/types";
import { settingsTabHref } from "../routes";
import { DeviceGrantSegment } from "./DeviceGrantSegment";
import {
  deviceAddress,
  deviceLabel,
  formatDeviceSeen,
  folderOn,
  isGuestDevice,
  type DeviceGrant,
  type LanNetwork,
  type PairedDevice,
  type SharePreset,
  type SharedFolder,
} from "./deviceGrants";

type Props = {
  tr: Translation;
  device: PairedDevice;
  grant: DeviceGrant;
  folders: SharedFolder[];
  networks: LanNetwork[];
  presets: SharePreset[];
  nameDraft: string;
  busy: boolean;
  onNameDraftChange: (value: string) => void;
  onRename: () => void;
  onGrantChange: (grant: DeviceGrant, mounts?: string[], networks?: string[]) => void;
  onShareChange: (preset: string, networks: string[]) => void;
  onForget?: () => void;
  onPairAgain?: () => void;
};

function networkLabel(network: LanNetwork): string {
  const kind = (network.kind || "").trim();
  return kind ? `${kind} · ${network.cidr}` : network.cidr;
}

export function DeviceDetailPane({
  tr,
  device,
  grant,
  folders,
  networks,
  presets,
  nameDraft,
  busy,
  onNameDraftChange,
  onRename,
  onGrantChange,
  onShareChange,
  onForget,
  onPairAgain,
}: Props) {
  const locked = !!device.revoked || busy;
  const guest = isGuestDevice(device);
  const address = deviceAddress(device);
  const granted = new Set(device.networks ?? []);
  const catalog = networks.filter((row) => row.cidr);
  const extra = (device.networks ?? []).filter((cidr) => !catalog.some((row) => row.cidr === cidr));
  const preset = (device.sharePreset || (guest && grant.chat === "on" ? "basic" : "off")).trim() || "off";
  const capOptions = [
    { value: "off" as const, label: tr.devicesGrantOff },
    { value: "ask" as const, label: tr.devicesGrantAsk },
    { value: "on" as const, label: tr.devicesGrantOn },
  ];
  const caps = [
    { key: "audio" as const, label: tr.devicesGrantAudio, help: tr.devicesGrantAudioHelp },
    { key: "video" as const, label: tr.devicesGrantVideo, help: tr.devicesGrantVideoHelp },
    {
      key: "inputControl" as const,
      label: tr.devicesGrantInputControl ?? "Remote input",
      help: tr.devicesGrantInputControlHelp ?? "This device can move the pointer and type on this PC. Off by default.",
    },
    { key: "chat" as const, label: tr.devicesGrantChat, help: tr.devicesGrantChatHelp },
    { key: "tools" as const, label: tr.devicesGrantTools, help: tr.devicesGrantToolsHelp },
    { key: "wake" as const, label: tr.devicesGrantWake, help: tr.devicesGrantWakeHelp },
    {
      key: "commands" as const,
      label: tr.devicesGrantCommands ?? "Commands",
      help: tr.devicesGrantCommandsHelp ?? "This device can run catalogued Tanit commands on this PC. Off by default.",
    },
  ];

  function toggleNetwork(cidr: string, on: boolean) {
    const next = new Set(granted);
    if (on) next.add(cidr);
    else next.delete(cidr);
    const list = [...next];
    if (guest) onShareChange(preset, list);
    else onGrantChange(grant, undefined, list);
  }

  return (
    <div className="pm-hg-tab flex min-h-0 min-w-0 flex-1 flex-col gap-2.5">
      <header className="pm-hg-sticky shrink-0 space-y-2 border-b border-border pb-2.5">
        <div className="min-w-0">
          <h2 className="pm-catalog-detail-title m-0">{deviceLabel(device)}</h2>
          <p className="m-0 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-muted-foreground">
            <span
              className={`pm-device-status-pill ${device.revoked ? "is-revoked" : "is-paired"}`}
            >
              {device.revoked ? tr.devicesRevoked : tr.devicesActive}
            </span>
            <span>{guest ? tr.devicesGuestKind : tr.devicesNativeKind}</span>
            <span>
              {tr.devicesLastSeen}: {formatDeviceSeen(device.lastSeen) || tr.devicesNeverSeen}
            </span>
            {address ? (
              <span>
                {tr.devicesAddress}: {address}
              </span>
            ) : null}
          </p>
        </div>
        {device.revoked ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn h-8 pm-btn-primary"
              disabled={busy || !onPairAgain}
              onClick={() => onPairAgain?.()}
            >
              {tr.devicesPairAgain}
            </button>
            <button type="button" className="btn h-8" disabled={busy || !onForget} onClick={() => onForget?.()}>
              {tr.devicesRemove}
            </button>
          </div>
        ) : null}
        <form
          className="pm-row !mt-0 max-w-md"
          onSubmit={(event) => {
            event.preventDefault();
            onRename();
          }}
        >
          <label className="sr-only" htmlFor="pm-device-rename">
            {tr.devicesRename}
          </label>
          <input
            id="pm-device-rename"
            className="h-8 w-full min-w-0 rounded-md border border-input bg-background px-2.5"
            type="text"
            value={nameDraft}
            maxLength={80}
            disabled={busy}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => onNameDraftChange(event.currentTarget.value)}
          />
          <button
            type="submit"
            className="btn h-8"
            disabled={busy || !nameDraft.trim() || nameDraft.trim() === deviceLabel(device)}
          >
            {tr.devicesRename}
          </button>
        </form>
      </header>

      {!guest && grant.vfs === "off" && !device.revoked ? (
        <ul className="pm-grant-next m-0 shrink-0">
          <li>{tr.devicesNextPhone}</li>
          <li>{tr.devicesNextNetwork}</li>
        </ul>
      ) : null}

      <div className="pm-device-detail-scroll">
        <div className="pm-device-perm-grid pb-1">
          {guest ? (
            <DeviceGrantSegment
              id="preset"
              className="is-wide"
              label={tr.devicesSharePreset}
              description={tr.devicesSharePresetHelp}
              value={preset}
              disabled={locked}
              options={[
                { value: "off", label: tr.devicesGrantOff },
                ...presets.map((row) => ({ value: row.id, label: row.name || row.id })),
              ]}
              onChange={(next) => onShareChange(next, [...granted])}
            />
          ) : (
            <>
              <DeviceGrantSegment
                id="folder"
                className="is-wide"
                label={tr.devicesFolderAccess}
                description={tr.devicesFolderHelp}
                asideLink={{ href: settingsTabHref("directories"), label: tr.devicesFolderDirectoriesLink }}
                value={grant.vfs}
                disabled={locked}
                options={[
                  { value: "off", label: tr.devicesGrantOff },
                  { value: "read", label: tr.devicesGrantRead },
                  { value: "write", label: tr.devicesGrantWrite },
                ]}
                onChange={(vfs) => onGrantChange({ ...grant, vfs })}
              >
                {grant.vfs !== "off" && folders.length > 0 ? (
                  <div className="pm-device-folder-picks" role="group" aria-label={tr.devicesFolderAccess}>
                    {folders.map((folder) => {
                      const on = folderOn(device, folder.name);
                      return (
                        <label key={folder.name} className="pm-custom-check-field cursor-pointer">
                          <Checkbox
                            checked={on}
                            disabled={locked}
                            onCheckedChange={(checked: boolean | "indeterminate") => {
                              const names = folders.map((row) => row.name);
                              const current = device.allMounts !== false ? names : device.mounts ?? [];
                              const next = new Set(current);
                              if (checked === true) next.add(folder.name);
                              else next.delete(folder.name);
                              onGrantChange(
                                grant,
                                names.filter((name) => next.has(name)),
                              );
                            }}
                          />
                          <span>{folder.label || folder.name}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : null}
              </DeviceGrantSegment>

              <DeviceGrantSegment
                id="search"
                className="is-wide"
                label={tr.devicesGrantSearch}
                description={tr.devicesGrantSearchHelp}
                value={grant.search}
                disabled={locked}
                options={[
                  { value: "off", label: tr.devicesGrantOff },
                  { value: "metadata", label: tr.devicesGrantSearchOnly },
                  { value: "content", label: tr.devicesGrantSearchOpen },
                ]}
                onChange={(search) => onGrantChange({ ...grant, search })}
              />

              {caps.map((cap) => (
                <DeviceGrantSegment
                  key={cap.key}
                  id={cap.key}
                  label={cap.label}
                  description={cap.help}
                  value={grant[cap.key]}
                  disabled={locked}
                  options={capOptions}
                  onChange={(level) => onGrantChange({ ...grant, [cap.key]: level })}
                />
              ))}
            </>
          )}

          <section className="pm-device-perm-card is-wide" aria-labelledby="networks-label">
            <h3 id="networks-label" className="m-0 font-semibold leading-snug text-foreground">
              {tr.devicesNetworks}
            </h3>
            <p className="pm-custom-check-help m-0 mt-1 text-muted-foreground">{tr.devicesNetworksHelp}</p>
            <div className="pm-device-folder-picks" role="group" aria-label={tr.devicesNetworks}>
              {catalog.map((network) => (
                <label key={network.cidr} className="pm-custom-check-field cursor-pointer">
                  <Checkbox
                    checked={granted.has(network.cidr)}
                    disabled={locked}
                    onCheckedChange={(checked: boolean | "indeterminate") => toggleNetwork(network.cidr, checked === true)}
                  />
                  <span>{networkLabel(network)}</span>
                </label>
              ))}
              {extra.map((cidr) => (
                <label key={cidr} className="pm-custom-check-field cursor-pointer">
                  <Checkbox
                    checked
                    disabled={locked}
                    onCheckedChange={(checked: boolean | "indeterminate") => toggleNetwork(cidr, checked === true)}
                  />
                  <span>{cidr}</span>
                </label>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
