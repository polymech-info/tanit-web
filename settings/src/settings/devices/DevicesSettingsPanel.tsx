import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, RefreshCw, Smartphone, Trash2 } from "lucide-react";

import { SplitPane } from "@pm/shared/components/settings/SplitPane";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@pm/shared/components/ui/alert-dialog";
import { formatT, useT } from "@/i18n/I18nContext";
import { useConfirmDialog } from "@/components/ConfirmDialogProvider";
import { DeviceDetailPane } from "./DeviceDetailPane";
import { DeviceDriveCard } from "./DeviceDriveCard";
import {
  deviceLabel,
  grantOf,
  type DeviceGrant,
  type LanNetwork,
  type PairedDevice,
  type SharePreset,
  type SharedFolder,
} from "./deviceGrants";
import "../services/services.css";
import "./devices.css";
import { TailscaleRequirementNote } from "../RequirementLinkNote";

type Rpc = <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;

type PairOffer = {
  uri: string;
  imageData?: string;
  expiresAt?: string;
  host?: string;
  addresses?: { host: string; adapter: string }[];
  port?: number;
  fingerprint?: string;
  name?: string;
  pairKind?: string;
};

type PairKind = "native" | "guest";

export function DevicesSettingsPanel({ rpc, pairNonce = "" }: { rpc: Rpc; pairNonce?: string }) {
  const tr = useT();
  const confirm = useConfirmDialog();
  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [folders, setFolders] = useState<SharedFolder[]>([]);
  const [networks, setNetworks] = useState<LanNetwork[]>([]);
  const [presets, setPresets] = useState<SharePreset[]>([]);
  const [pairKind, setPairKind] = useState<PairKind>("native");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [link, setLink] = useState("");
  const [nameDraft, setNameDraft] = useState("");
  const [found, setFound] = useState<{ name: string; host: string; port: number; role: string }[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [watching, setWatching] = useState(false);
  const [offer, setOffer] = useState<PairOffer | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const seen = useRef<Set<string>>(new Set());
  const seenReady = useRef(false);
  const busyRef = useRef(false);
  const watchingRef = useRef(false);
  const lastPairNonce = useRef("");
  const [requestingPair, setRequestingPair] = useState(false);
  const pairRequest = useRef(0);

  const loadInFlightRef = useRef(false);

  const load = useCallback(async (quiet = false, fast = false) => {
    if (quiet && (busyRef.current || loadInFlightRef.current)) return;
    loadInFlightRef.current = true;
    if (!quiet) setBusy(true);
    try {
      const data = await rpc<{
        devices?: PairedDevice[];
        folders?: SharedFolder[];
        networks?: LanNetwork[];
        presets?: SharePreset[];
        partial?: boolean;
      }>("settingsDevicesGet", fast ? { fast: true } : undefined);
      const next = Array.isArray(data.devices) ? data.devices : [];
      const fresh = seenReady.current && watchingRef.current
        ? next.find((device) => !device.revoked && !seen.current.has(device.id))
        : undefined;
      seenReady.current = true;
      setDevices(next);
      if (!data.partial) {
        setFolders(Array.isArray(data.folders) ? data.folders.filter((folder) => folder?.name) : []);
        setNetworks(Array.isArray(data.networks) ? data.networks.filter((row) => row?.cidr) : []);
        setPresets(Array.isArray(data.presets) ? data.presets.filter((row) => row?.id) : []);
      }
      setSelectedId((current) => {
        if (fresh) return fresh.id;
        if (current && next.some((device) => device.id === current)) return current;
        const active = next.find((device) => !device.revoked);
        return (active ?? next[0])?.id ?? null;
      });
      if (fresh) {
        setWatching(false);
        setOffer(null);
        setNote("");
      }
      seen.current = new Set(next.map((device) => device.id));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr.devicesLoadFailed);
    } finally {
      loadInFlightRef.current = false;
      if (!quiet) setBusy(false);
    }
  }, [rpc, tr.devicesLoadFailed]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Show the paired device tree immediately, then hydrate networks/folders/presets in the background.
      await load(false, true);
      if (!cancelled) {
        window.setTimeout(() => {
          if (!cancelled) void load(true, false);
        }, 50);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    watchingRef.current = watching;
  }, [watching]);

  useEffect(() => {
    if (!watching) return;
    const timer = window.setInterval(() => {
      void load(true);
    }, 2000);
    const expires = Date.parse(offer?.expiresAt ?? "");
    const stop = window.setTimeout(() => {
      setWatching(false);
      setOffer(null);
      void load(true);
    }, Number.isFinite(expires) ? Math.max(0, expires - Date.now()) : 300000);
    const onFocus = () => {
      void load(true);
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
      window.removeEventListener("focus", onFocus);
    };
  }, [watching, load, offer]);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const ordered = [...devices].sort(
      (a, b) => Number(!!a.revoked) - Number(!!b.revoked) || deviceLabel(a).localeCompare(deviceLabel(b)),
    );
    if (!needle) return ordered;
    return ordered.filter((device) =>
      [device.name, device.id].some((value) => String(value ?? "").toLocaleLowerCase().includes(needle)),
    );
  }, [devices, query]);

  const paired = visible.filter((device) => !device.revoked);
  const revoked = visible.filter((device) => device.revoked);
  const selected = devices.find((device) => device.id === selectedId) ?? null;
  const grant = selected ? grantOf(selected) : null;

  useEffect(() => {
    setNameDraft(selected ? deviceLabel(selected) : "");
  }, [selected?.id, selected?.name]);

  async function rename(device: PairedDevice) {
    const name = nameDraft.trim();
    if (!name || name === deviceLabel(device)) return;
    setBusy(true);
    setError(null);
    try {
      const data = await rpc<{ devices?: PairedDevice[]; folders?: SharedFolder[] }>("settingsDevicesRename", {
        id: device.id,
        name,
      });
      setDevices(Array.isArray(data.devices) ? data.devices : []);
      if (Array.isArray(data.folders))
        setFolders(data.folders.filter((folder) => folder?.name));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveGrant(device: PairedDevice, next: DeviceGrant, mounts?: string[], nextNetworks?: string[]) {
    setBusy(true);
    setError(null);
    try {
      const data = await rpc<{ devices?: PairedDevice[]; folders?: SharedFolder[] }>("settingsDevicesGrant", {
        id: device.id,
        vfs: next.vfs,
        audio: next.audio,
        video: next.video,
        inputControl: next.inputControl,
        chat: next.chat,
        tools: next.tools,
        wake: next.wake,
        commands: next.commands,
        search: next.search,
        ...(mounts !== undefined ? { mounts } : {}),
        ...(nextNetworks !== undefined ? { networks: nextNetworks } : {}),
      });
      setDevices(Array.isArray(data.devices) ? data.devices : []);
      if (Array.isArray(data.folders))
        setFolders(data.folders.filter((folder) => folder?.name));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function revoke(device: PairedDevice) {
    if (!(await confirm(formatT(tr.devicesConfirm, deviceLabel(device)), tr.devicesRevoke))) return;
    setBusy(true);
    setError(null);
    try {
      const data = await rpc<{ devices?: PairedDevice[] }>("settingsDevicesRevoke", { id: device.id });
      setDevices(Array.isArray(data.devices) ? data.devices : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function forget(device: PairedDevice) {
    if (!(await confirm(formatT(tr.devicesConfirmRemove, deviceLabel(device)), tr.devicesRemove))) return;
    setBusy(true);
    setError(null);
    try {
      const data = await rpc<{ devices?: PairedDevice[] }>("settingsDevicesForget", { id: device.id });
      const next = Array.isArray(data.devices) ? data.devices : [];
      setDevices(next);
      setSelectedId((current) => (current === device.id ? (next.find((row) => !row.revoked) ?? next[0])?.id ?? null : current));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function pairAgain(device: PairedDevice) {
    if (!(await confirm(formatT(tr.devicesConfirmPairAgain, deviceLabel(device)), tr.devicesPairAgain))) return;
    setBusy(true);
    setError(null);
    try {
      const data = await rpc<{ devices?: PairedDevice[]; folders?: SharedFolder[] }>("settingsDevicesRepair", {
        id: device.id,
      });
      setDevices(Array.isArray(data.devices) ? data.devices : []);
      if (Array.isArray(data.folders))
        setFolders(data.folders.filter((folder) => folder?.name));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveShare(device: PairedDevice, preset: string, nextNetworks: string[]) {
    setBusy(true);
    setError(null);
    try {
      const data = await rpc<{ devices?: PairedDevice[] }>("settingsDevicesGrant", {
        id: device.id,
        sharePreset: preset,
        networks: nextNetworks,
      });
      setDevices(Array.isArray(data.devices) ? data.devices : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function pair(pairHost = "", kind: PairKind = pairKind) {
    if (requestingPair) return;
    const request = ++pairRequest.current;
    setPairKind(kind);
    setRequestingPair(true);
    setWatching(false);
    setOffer(null);
    setBusy(true);
    setError(null);
    setLinkCopied(false);
    try {
      const data = await rpc<PairOffer>("settingsDevicesPair", { pairHost, pairKind: kind });
      if (request !== pairRequest.current) return;
      if (!data.uri) throw new Error(tr.devicesLoadFailed);
      setOffer(data);
      setNote("");
      setWatching(true);
    } catch (err) {
      if (request !== pairRequest.current) return;
      setOffer(null);
      setWatching(false);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (request === pairRequest.current) {
        setRequestingPair(false);
        setBusy(false);
      }
    }
  }

  useEffect(() => {
    if (!pairNonce || pairNonce === lastPairNonce.current) return;
    lastPairNonce.current = pairNonce;
    void pair();
  }, [pairNonce]);

  async function addLink() {
    const value = link.trim();
    if (!value) return;
    setBusy(true);
    setError(null);
    setNote("");
    try {
      const data = await rpc<{ devices?: PairedDevice[] }>("settingsDevicesAccept", { link: value });
      const next = Array.isArray(data.devices) ? data.devices : [];
      const fresh = next.find((device) => !device.revoked && !seen.current.has(device.id));
      setDevices(next);
      seen.current = new Set(next.map((device) => device.id));
      if (fresh) setSelectedId(fresh.id);
      setLink("");
      setWatching(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function discover() {
    setDiscovering(true);
    setError(null);
    setNote(tr.devicesDiscovering);
    try {
      const data = await rpc<{ peers?: { name?: string; host?: string; port?: number; role?: string }[] }>(
        "settingsDevicesDiscover",
      );
      const peers = Array.isArray(data.peers) ? data.peers : [];
      setFound(
        peers
          .filter((row) => row.host && row.port)
          .map((row) => ({
            name: (row.name || "").trim() || row.host || "",
            host: row.host || "",
            port: row.port || 0,
            role: (row.role || "").trim() || "computer",
          })),
      );
      setNote(peers.length === 0 ? tr.devicesDiscoverEmpty : "");
    } catch (err) {
      setFound([]);
      setError(err instanceof Error ? err.message : String(err));
      setNote("");
    } finally {
      setDiscovering(false);
    }
  }

  function renderRow(device: PairedDevice) {
    return (
      <button
        key={device.id}
        type="button"
        className={`pm-custom-tree-row item pm-svc-tree-row${selectedId === device.id ? " active" : ""}${device.revoked ? " is-disabled" : ""}`}
        onClick={() => setSelectedId(device.id)}
      >
        <Smartphone className="pm-svc-tree-icon size-4 shrink-0" strokeWidth={1.75} aria-hidden />
        <span className="pm-custom-tree-label min-w-0">
          <span className="pm-custom-tree-text">{deviceLabel(device)}</span>
        </span>
      </button>
    );
  }

  return (
    <div className="pm-catalog-panel pm-devices-catalog">
      <div className="pm-catalog-toolbar pm-grants-toolbar">
        <p className="pm-grants-toolbar-hint w-full">{tr.descDevices}</p>
        <TailscaleRequirementNote text={tr.devicesTailscaleNote} linkLabel={tr.devicesTailscaleLink} />
        <div className="pm-devices-pair-row">
          <input
            className="pm-custom-editor-search h-8"
            type="text"
            value={link}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => setLink(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && link.trim() && !busy) {
                event.preventDefault();
                void addLink();
              }
            }}
            placeholder={tr.devicesLinkPlaceholder}
            aria-label={tr.devicesLinkHint}
          />
          <button type="button" className="btn h-8 pm-btn-primary" disabled={busy || !link.trim()} onClick={() => void addLink()}>
            {tr.devicesLinkAdd}
          </button>
          <button type="button" className="btn h-8" disabled={discovering} onClick={() => void discover()} aria-busy={discovering}>
            {tr.devicesDiscover}
          </button>
          <button type="button" className="btn h-8" disabled={busy || requestingPair} onClick={() => void pair("", "native")}>
            {requestingPair && pairKind === "native" ? tr.loading : tr.devicesAdd}
          </button>
          <button type="button" className="btn h-8" disabled={busy || requestingPair} onClick={() => void pair("", "guest")}>
            {requestingPair && pairKind === "guest" ? tr.loading : tr.devicesShareChat}
          </button>
        </div>
        <p className="pm-grants-toolbar-hint">{tr.devicesLinkHint}</p>
        {note ? <p className="pm-grants-toolbar-hint">{note}</p> : null}
      </div>

      {error ? (
        <p className="pm-error m-0 shrink-0">{error}</p>
      ) : null}

      {found.length > 0 ? (
        <section className="flex shrink-0 flex-col gap-1.5 px-0.5" aria-label={tr.devicesNearby}>
          <h3 className="pm-device-sights-label">{tr.devicesNearby}</h3>
          <ul className="pm-device-sights">
            {found.map((row) => (
              <li key={`${row.host}:${row.port}:${row.role}`} className="pm-device-sight">
                <span className="pm-device-sight-name">{row.name}</span>
                <span className="pm-device-sight-meta">
                  <span>{row.role}</span>
                  <span className="pm-device-sight-addr">{`${row.host}:${row.port}`}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-none">
        <SplitPane
          autoSaveId="pm.settings.split.devices"
          className="pm-custom-workbench pm-catalog-workbench"
          defaultSize={272}
          minSize={200}
          maxSize={420}
          ariaLabel={tr.splitTreeAria}
          title={tr.splitTreeTip}
          start={
            <div className="pm-custom-tree">
              <div className="pm-custom-tree-head">
                <strong>{tr.tabDevices}</strong>
                <span>{devices.length}</span>
              </div>
              <input
                className="pm-custom-tree-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
                placeholder={tr.devicesSearch}
                aria-label={tr.devicesSearch}
              />
              <div className="pm-custom-tree-scroll">
                {visible.length === 0 ? (
                  <div className="px-1.5 py-2 text-muted-foreground">
                    {busy ? tr.loading : error ? "" : tr.devicesEmpty}
                  </div>
                ) : (
                  <>
                    {paired.length > 0 ? (
                      <div className="pm-custom-tree-group expanded">
                        <div className="pm-custom-tree-row group">
                          <span className="pm-custom-tree-label">
                            <span className="pm-custom-tree-text">{tr.devicesActive}</span>
                          </span>
                          <span className="pm-custom-node-meta pm-catalog-tree-meta">
                            <small>{paired.length}</small>
                          </span>
                        </div>
                        {paired.map(renderRow)}
                      </div>
                    ) : null}
                    {revoked.length > 0 ? (
                      <div className="pm-custom-tree-group expanded">
                        <div className="pm-custom-tree-row group">
                          <span className="pm-custom-tree-label">
                            <span className="pm-custom-tree-text">{tr.devicesRevoked}</span>
                          </span>
                          <span className="pm-custom-node-meta pm-catalog-tree-meta">
                            <small>{revoked.length}</small>
                          </span>
                        </div>
                        {revoked.map(renderRow)}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
              <div className="pm-custom-tree-toolbar" aria-label={tr.tabDevices}>
                <button type="button" title={tr.devicesAdd} aria-label={tr.devicesAdd} disabled={busy || requestingPair} onClick={() => void pair()}>
                  <Plus className="size-3.5" aria-hidden />
                </button>
                <button
                  type="button"
                  title={tr.sessionsRefresh}
                  aria-label={tr.sessionsRefresh}
                  disabled={busy}
                  onClick={() => void load()}
                >
                  <RefreshCw className={`size-3.5${busy ? " animate-spin" : ""}`} aria-hidden />
                </button>
                <button
                  type="button"
                  title={selected?.revoked ? tr.devicesRemove : tr.devicesRevoke}
                  aria-label={selected?.revoked ? tr.devicesRemove : tr.devicesRevoke}
                  disabled={busy || !selected}
                  onClick={() => {
                    if (!selected) return;
                    void (selected.revoked ? forget(selected) : revoke(selected));
                  }}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              </div>
            </div>
          }
          end={
            <div className="pm-provider-card pm-custom-editor-pane pm-catalog-detail pm-svc-detail flex min-h-0 flex-col">
              {selected && grant ? (
                <DeviceDetailPane
                  tr={tr}
                  device={selected}
                  grant={grant}
                  folders={folders}
                  networks={networks}
                  presets={presets}
                  nameDraft={nameDraft}
                  busy={busy}
                  onNameDraftChange={setNameDraft}
                  onRename={() => void rename(selected)}
                  onGrantChange={(next, mounts, nextNetworks) => void saveGrant(selected, next, mounts, nextNetworks)}
                  onShareChange={(preset, nextNetworks) => void saveShare(selected, preset, nextNetworks)}
                  onForget={() => void forget(selected)}
                  onPairAgain={() => void pairAgain(selected)}
                />
              ) : (
                <p className="m-0 text-muted-foreground">
                  {devices.length === 0 ? tr.devicesEmpty : tr.devicesSelect}
                </p>
              )}
            </div>
          }
        />
      </div>
      <DeviceDriveCard rpc={rpc} selected={selected} />
      <AlertDialog
        open={requestingPair || !!offer}
        onOpenChange={(open) => {
          if (open) return;
          ++pairRequest.current;
          if (requestingPair) setBusy(false);
          setRequestingPair(false);
          setOffer(null);
          setWatching(false);
          setNote("");
        }}
      >
        <AlertDialogContent className="pm-device-pair-dialog text-sm [overflow-wrap:anywhere]">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {(pairKind === "guest" ? tr.devicesShareChat : tr.devicesAdd)}
              {offer?.name ? ` · ${offer.name}` : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {offer ? (pairKind === "guest" ? tr.devicesPairOpenedGuest : tr.devicesPairOpened) : tr.loading}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="pm-device-pair-kinds" role="tablist" aria-label={tr.devicesAdd}>
            <button
              type="button"
              role="tab"
              aria-selected={pairKind === "native"}
              className={`btn h-8${pairKind === "native" ? " pm-btn-primary" : ""}`}
              disabled={requestingPair}
              onClick={() => void pair(offer?.host || "", "native")}
            >
              {tr.devicesPairNative}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={pairKind === "guest"}
              className={`btn h-8${pairKind === "guest" ? " pm-btn-primary" : ""}`}
              disabled={requestingPair}
              onClick={() => void pair(offer?.host || "", "guest")}
            >
              {tr.devicesPairGuest}
            </button>
          </div>
          {offer ? (
            <>
              {offer.addresses?.length ? (
                <label className="flex min-w-0 items-center gap-2">
                  <span>{tr.devicesPairAddress}</span>
                  <select
                    className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2"
                    value={offer.host}
                    disabled={offer.addresses.length === 1}
                    onChange={(event) => void pair(event.currentTarget.value, pairKind)}
                  >
                    {offer.addresses.map(({ host, adapter }) => (
                      <option key={host} value={host}>{adapter ? `${adapter} · ${host}` : host}</option>
                    ))}
                  </select>
                </label>
              ) : <span>{offer.host}</span>}
              {offer.imageData ? (
                <img className="pm-device-pair-qr" alt="" src={`data:image/bmp;base64,${offer.imageData}`} />
              ) : null}
              <label className="pm-device-pair-field">
                <span>{pairKind === "guest" ? tr.devicesPairGuestLink : tr.devicesPairLink}</span>
                <textarea className="pm-device-pair-link" readOnly rows={3} value={offer.uri} />
              </label>
              {pairKind === "guest" ? <p className="m-0 text-xs text-muted-foreground">{tr.devicesPairGuestHint}</p> : null}
              {offer.fingerprint ? (
                <p className="m-0 text-xs text-muted-foreground">
                  {tr.devicesPairFingerprint}: <code>{offer.fingerprint}</code>
                </p>
              ) : null}
            </>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>{tr.devicesPairCancel}</AlertDialogCancel>
            <AlertDialogAction
              disabled={!offer}
              onClick={(event) => {
                event.preventDefault();
                if (!offer) return;
                const request = pairRequest.current;
                void navigator.clipboard?.writeText(offer.uri).then(() => {
                  if (request === pairRequest.current) setLinkCopied(true);
                }).catch(() => {});
              }}
            >
              {linkCopied ? tr.devicesPairCopied : tr.devicesPairCopy}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}