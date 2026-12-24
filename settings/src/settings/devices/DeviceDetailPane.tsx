import { Checkbox } from "@/components/ui/checkbox";
import type { Translation } from "@pm/shared/i18n/types";
import { settingsTabHref } from "../routes";
import { DeviceGrantSegment } from "./DeviceGrantSegment";
import {
  deviceAddress,
  deviceLabel,
  formatDeviceSeen,
  folderOn,
  type DeviceGrant,
  type PairedDevice,
  type SharedFolder,
} from "./deviceGrants";

type Props = {
  tr: Translation;
  device: PairedDevice;
  grant: DeviceGrant;
  folders: SharedFolder[];
  nameDraft: string;
  busy: boolean;
  onNameDraftChange: (value: string) => void;
  onRename: () => void;
  onGrantChange: (grant: DeviceGrant, mounts?: string[]) => void;
  onForget?: () => void;
  onPairAgain?: () => void;
};

export function DeviceDetailPane({
  tr,
  device,
  grant,
  folders,
  nameDraft,
  busy,
  onNameDraftChange,
  onRename,
  onGrantChange,
  onForget,
  onPairAgain,
}: Props) {
  const locked = !!device.revoked || busy;
  const address = deviceAddress(device);
  const capOptions = [
    { value: "off" as const, label: tr.devicesGrantOff },
    { value: "ask" as const, label: tr.devicesGrantAsk },
    { value: "on" as const, label: tr.devicesGrantOn },
  ];
  const caps = [
    { key: "audio" as const, label: tr.devicesGrantAudio, help: tr.devicesGrantAudioHelp },
    { key: "video" as const, label: tr.devicesGrantVideo, help: tr.devicesGrantVideoHelp },
    { key: "chat" as const, label: tr.devicesGrantChat, help: tr.devicesGrantChatHelp },
    { key: "tools" as const, label: tr.devicesGrantTools, help: tr.devicesGrantToolsHelp },
    { key: "wake" as const, label: tr.devicesGrantWake, help: tr.devicesGrantWakeHelp },
  ];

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

      {grant.vfs === "off" && !device.revoked ? (
        <ul className="pm-grant-next m-0 shrink-0">
          <li>{tr.devicesNextPhone}</li>
          <li>{tr.devicesNextNetwork}</li>
        </ul>
      ) : null}

      <div className="pm-device-perm-grid pb-1">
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
                      onCheckedChange={(checked) => {
                        const catalog = folders.map((row) => row.name);
                        const current = device.allMounts !== false ? catalog : device.mounts ?? [];
                        const next = new Set(current);
                        if (checked === true) next.add(folder.name);
                        else next.delete(folder.name);
                        onGrantChange(
                          grant,
                          catalog.filter((name) => next.has(name)),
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
      </div>
    </div>
  );
}