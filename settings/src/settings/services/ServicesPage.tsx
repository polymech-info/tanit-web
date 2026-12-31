import { useEffect, useState } from "react";
import { Blocks, Bot, HardDrive, Network, RefreshCw, Waypoints } from "lucide-react";
import { SplitPane } from "@pm/shared/components/settings/SplitPane";
import {
  readAppFeatures,
  resolveEnabledServiceSlotIds,
} from "@pm/shared/settings/featurePolicy";
import { formatT, useT } from "@/i18n/I18nContext";
import { Checkbox } from "@/components/ui/checkbox";
import { ServiceDetailPane } from "./ServiceDetails";
import {
  serviceAutostart,
  useServiceController,
  useServiceLogTail,
  type Phase,
  type Rpc,
  type ServiceDetailTab,
  type ServiceId,
} from "./serviceController";
import "./services.css";

const ICONS = {
  ipc: Waypoints,
  node: Network,
  agent: Bot,
  mcp: Blocks,
  drive: HardDrive,
} as const;

function phaseLabel(tr: ReturnType<typeof useT>, phase: Phase): string {
  if (phase === "starting") return tr.svcStarting;
  if (phase === "stopping") return tr.svcStopping;
  if (phase === "restarting") return tr.svcRestarting;
  if (phase === "failed") return tr.svcFailed;
  if (phase === "unknown") return tr.svcUnknown;
  if (phase === "running") return tr.svcRunning;
  return tr.svcStopped;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

type ServiceCopy = {
  title: string;
  help: string;
  system?: string;
};

function serviceCopy(tr: ReturnType<typeof useT>): Record<ServiceId, ServiceCopy> {
  return {
    ipc: { title: tr.svcIpcTitle, help: tr.svcIpcHelp, system: tr.svcSystem },
    node: { title: tr.svcNodeTitle, help: tr.svcNodeHelp },
    agent: { title: tr.svcAgentTitle, help: tr.svcAgentHelp },
    mcp: { title: tr.svcMcpTitle, help: tr.svcMcpHelp },
    drive: { title: tr.svcDriveTitle, help: tr.svcDriveHelp },
  };
}

function serviceEndpoint(
  tr: ReturnType<typeof useT>,
  id: ServiceId,
  phase: Phase,
  autostart: boolean,
  controller: ReturnType<typeof useServiceController>,
): { label: string; value: string } {
  if (id === "ipc") {
    return { label: tr.svcAutomatic, value: autostart ? tr.svcEnabled : tr.svcDisabled };
  }
  if (id === "drive") {
    const letter = `${controller.drive.letter || controller.savedDrive.letter || "T"}:`;
    const home = controller.drive.homeLetter || controller.savedDrive.homeLetter;
    const offered = controller.drive.home && home
      ? formatT(tr.svcDriveWithHome, letter, `${home}:`)
      : letter;
    return {
      label: tr.svcDriveLetter,
      value: phase === "running" ? formatT(tr.svcDriveMounted, offered) : offered,
    };
  }
  const bound = id === "node"
    ? controller.savedNode.boundPort
    : id === "agent"
      ? controller.savedAgent.boundPort
      : 0;
  const local = id === "node"
    ? `127.0.0.1:${controller.savedNode.port}`
    : id === "agent"
      ? `${controller.savedAgent.host}:${controller.savedAgent.port}`
      : `${controller.savedMcp.host}:${controller.savedMcp.port}`;
  const networked = (id === "node" || id === "agent") && phase === "running" && bound > 0;
  return {
    label: networked ? tr.svcBoundPort : tr.svcLocalEndpoint,
    value: networked ? formatT(tr.svcTlsShort, bound) : local,
  };
}

export function ServicesPage({ rpc }: { rpc: Rpc }) {
  const tr = useT();
  const controller = useServiceController(rpc);
  const copy = serviceCopy(tr);
  const serviceIds = resolveEnabledServiceSlotIds(readAppFeatures()) as ServiceId[];
  const visibleIds = serviceIds.length ? serviceIds : (["ipc"] as ServiceId[]);
  const [selectedId, setSelectedId] = useState<ServiceId>(visibleIds[0] ?? "ipc");
  const [detailTab, setDetailTab] = useState<ServiceDetailTab>("config");
  const selected = controller.rows.find((item) => item.id === selectedId);
  const selectedPhase = selected
    ? controller.shownPhase(selectedId, selected.running)
    : controller.pageError ? "unknown" : "stopped";
  const logTabActive = detailTab === "activity" || detailTab === "console";
  const serviceLog = useServiceLogTail(rpc, selectedId, logTabActive);

  useEffect(() => {
    if (visibleIds.includes(selectedId))
      return;
    setSelectedId(visibleIds[0] ?? "ipc");
  }, [selectedId, visibleIds]);

  function selectService(id: ServiceId) {
    if (id !== selectedId) {
      controller.discard(selectedId);
      setDetailTab("config");
    }
    setSelectedId(id);
  }

  return (
    <div className="pm-catalog-panel pm-services-catalog">
      <div className="pm-catalog-toolbar pm-grants-toolbar">
        <p className="pm-grants-toolbar-hint w-full">{tr.descServices}</p>
        <label className="pm-custom-check-field m-0 flex w-full cursor-pointer items-start gap-2">
          <Checkbox
            className="mt-0.5"
            checked={controller.trayAutostart}
            disabled={controller.trayStartupBusy || !!controller.pageError}
            onCheckedChange={(checked) => void controller.setTrayAutostart(checked === true)}
          />
          <span>
            <span className="font-medium text-foreground">{tr.svcStartTray}</span>
            <span className="mt-0.5 block text-muted-foreground">{tr.svcStartTrayHelp}</span>
          </span>
        </label>
        <label className="pm-custom-check-field m-0 flex w-full cursor-pointer items-start gap-2">
          <Checkbox
            className="mt-0.5"
            checked={controller.trayStartup}
            disabled={controller.trayStartupBusy || !!controller.pageError}
            onCheckedChange={(checked) => void controller.setTrayStartup(checked === true)}
          />
          <span>
            <span className="font-medium text-foreground">{tr.svcStartWithWindows}</span>
            <span className="mt-0.5 block text-muted-foreground">{tr.svcStartWithWindowsHelp}</span>
          </span>
        </label>
        <p className="pm-svc-meter m-0 shrink-0 self-end">
          <span className="pm-svc-meter-label">{tr.svcActiveServices}</span>
          <span
            className="pm-svc-meter-value--compact"
            aria-label={`${formatT(tr.svcCountRunning, controller.runningCount)}, ${formatT(tr.svcCountStopped, controller.stoppedCount)}`}
          >
            {pad(controller.runningCount)}
            <span> / {pad(visibleIds.length)}</span>
          </span>
        </p>
      </div>

      {controller.pageError ? (
        <p className="pm-svc-fault m-0 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2">
          {controller.pageError}
          <button type="button" className="btn" onClick={() => void controller.load()}>{tr.svcRefresh}</button>
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <SplitPane
          autoSaveId="pm.settings.split.services"
          className="pm-custom-workbench pm-catalog-workbench"
          defaultSize={272}
          minSize={200}
          maxSize={420}
          ariaLabel={tr.splitTreeAria}
          title={tr.splitTreeTip}
          start={
            <div className="pm-custom-tree">
              <div className="pm-custom-tree-head">
                <strong>{tr.titleServices}</strong>
                <span>{visibleIds.length}</span>
              </div>
              <div className="pm-custom-tree-scroll">
                {visibleIds.map((id) => {
                  const row = controller.rows.find((item) => item.id === id);
                  const phase = row
                    ? controller.shownPhase(id, row.running)
                    : controller.pageError ? "unknown" : "stopped";
                  const Icon = ICONS[id];
                  const autostartOn = serviceAutostart(id, row);
                  const endpoint = serviceEndpoint(tr, id, phase, autostartOn, controller);
                  const autostartOff = !autostartOn;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`pm-custom-tree-row item pm-svc-tree-row${selectedId === id ? " active" : ""}`}
                      onClick={() => selectService(id)}
                    >
                      <Icon className="pm-svc-tree-icon size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                      <span className="pm-custom-tree-label min-w-0">
                        <span className="pm-custom-tree-text">
                          {copy[id].title}
                          {"system" in copy[id] && copy[id].system ? (
                            <span className="pm-svc-tree-system"> · {copy[id].system}</span>
                          ) : null}
                        </span>
                      </span>
                      <span className="pm-custom-node-meta pm-catalog-tree-meta pm-svc-tree-meta">
                        <span className={`pm-svc-tree-phase is-${phase}`} title={phaseLabel(tr, phase)} />
                        <small className="truncate" title={endpoint.value}>{endpoint.value}</small>
                        {autostartOff ? <small className="pm-svc-tree-off">{tr.svcDisabled}</small> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="pm-custom-tree-toolbar" aria-label={tr.titleServices}>
                <button
                  type="button"
                  title={tr.svcRefresh}
                  aria-label={tr.svcRefresh}
                  disabled={controller.busyId !== null}
                  onClick={() => void controller.load()}
                >
                  <RefreshCw className={`size-3.5${controller.busyId !== null ? " animate-spin" : ""}`} aria-hidden />
                </button>
              </div>
            </div>
          }
          end={
            <div className="pm-provider-card pm-custom-editor-pane pm-catalog-detail pm-svc-detail">
              <ServiceDetailPane
                tr={tr}
                id={selectedId}
                title={copy[selectedId].title}
                description={copy[selectedId].help}
                system={"system" in copy[selectedId] ? copy[selectedId].system : undefined}
                detailTab={detailTab}
                onDetailTabChange={setDetailTab}
                output={serviceLog.output}
                logPath={serviceLog.path}
                onRefreshLog={serviceLog.refresh}
                onClearLog={() => void serviceLog.clearLog()}
                autostart={serviceAutostart(selectedId, selected)}
                phase={selectedPhase}
                phaseLabel={phaseLabel(tr, selectedPhase)}
                endpoint={serviceEndpoint(tr, selectedId, selectedPhase, serviceAutostart(selectedId, selected), controller)}
                controller={controller}
              />
            </div>
          }
        />
      </div>
    </div>
  );
}