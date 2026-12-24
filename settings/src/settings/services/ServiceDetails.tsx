import { useEffect, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Translation } from "@pm/shared/i18n/types";
import { ServiceActivity } from "./ServiceActivity";
import { ServiceConfiguration } from "./ServiceConfiguration";
import { ServiceConsole } from "./ServiceConsole";
import { serviceCommandLines, useServiceController, type Phase, type ServiceDetailTab, type ServiceId } from "./serviceController";

type Controller = ReturnType<typeof useServiceController>;

function ServiceCommand({ tr, lines }: { tr: Translation; lines: string[] }) {
  const [copied, setCopied] = useState(false);
  if (lines.length === 0) return null;
  const text = lines.join("\n");
  return (
    <div className="pm-svc-command">
      <span className="pm-svc-command-label">{tr.svcCommand}</span>
      <code>{text}</code>
      <button
        type="button"
        className="btn"
        onClick={() => {
          void navigator.clipboard.writeText(text).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1200);
          }).catch(() => {});
        }}
      >
        {copied ? tr.svcCommandCopied : tr.svcCommandCopy}
      </button>
    </div>
  );
}

function faultText(tr: Translation, fault: string): string {
  if (fault === "port") return tr.svcPortInvalid;
  if (fault === "same") return tr.svcPortSame;
  if (fault === "host") return tr.svcHostRequired;
  if (fault === "letter") return tr.svcDriveLetterInvalid;
  if (fault === "homeLetter") return tr.svcDriveHomeLetterSame;
  return fault;
}

export function ServiceDetailPane({
  tr,
  id,
  title,
  description,
  system,
  detailTab,
  onDetailTabChange,
  output,
  logPath,
  onRefreshLog,
  onClearLog,
  autostart,
  phase,
  phaseLabel,
  endpoint,
  controller,
}: {
  tr: Translation;
  id: ServiceId;
  title: string;
  description: string;
  system?: string;
  detailTab: ServiceDetailTab;
  onDetailTabChange: (tab: ServiceDetailTab) => void;
  output: string;
  logPath?: string;
  onRefreshLog?: () => void;
  onClearLog?: () => void;
  autostart: boolean;
  phase: Phase;
  phaseLabel: string;
  endpoint: { label: string; value: string };
  controller: Controller;
}) {
  const [auto, setAuto] = useState(autostart);
  const configDirty = id === "agent"
    ? controller.agentDirty
    : id === "node"
      ? controller.nodeDirty
      : id === "mcp"
        ? controller.mcpDirty
        : id === "drive"
          ? controller.driveDirty
          : false;
  const dirty = configDirty || auto !== autostart;
  const running = phase === "running";
  const waiting = phase === "starting" || phase === "stopping" || phase === "restarting";
  const busy = controller.busyId === id;
  const fault = faultText(tr, controller.fault[id] ?? "");
  const saveLabel = configDirty && running ? tr.svcApplyRestart : tr.svcSaveChanges;
  const showActivity = id !== "ipc";
  const tab = showActivity ? detailTab : "config";
  const primary = phase !== "running" && phase !== "stopping";
  const actionLabel = phase === "failed"
    ? tr.svcRetry
    : phase === "unknown"
      ? tr.svcRefresh
      : phase === "running" || phase === "stopping"
        ? tr.svcStop
        : tr.svcStartService;

  useEffect(() => {
    setAuto(autostart);
  }, [id, autostart]);

  const save = async () => {
    const ok = configDirty
      ? await controller.apply(id, running, auto)
      : auto !== autostart
        ? await controller.setAutostart(id, auto)
        : true;
    if (ok) setAuto(auto);
  };

  function runPrimaryAction() {
    if (phase === "unknown") void controller.load();
    else if (phase === "running") void controller.stop(id);
    else void controller.start(id);
  }

  return (
    <div className="pm-hg-tab" aria-busy={busy}>
      <header className="pm-hg-sticky pm-svc-detail-head">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="pm-catalog-detail-title m-0">
              {title}
              {system ? <span className="pm-svc-detail-system"> · {system}</span> : null}
            </h2>
            <p className={`pm-svc-detail-status is-${phase} m-0 mt-1`}>
              <i className={waiting ? "is-busy" : ""} aria-hidden="true" />
              <span aria-live="polite">{phaseLabel}</span>
              <span className="pm-svc-detail-sep" aria-hidden>·</span>
              <span className="text-muted-foreground">
                {endpoint.label}: {endpoint.value}
              </span>
            </p>
            <p className="pm-catalog-detail-desc m-0 mt-1">{description}</p>
            <ServiceCommand
              tr={tr}
              lines={serviceCommandLines(id, controller.agent, controller.node, controller.mcp, controller.drive)}
            />
          </div>
          <div className="pm-catalog-detail-actions flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              className={`btn${primary ? " pm-btn-primary" : ""}`}
              disabled={busy || waiting}
              onClick={runPrimaryAction}
            >
              {actionLabel}
            </button>
            {running ? (
              <button type="button" className="btn" disabled={busy} onClick={() => void controller.restart(id)}>
                {tr.svcRestart}
              </button>
            ) : null}
          </div>
        </div>

      </header>

      {showActivity ? (
        <Tabs
          value={tab}
          onValueChange={(value) => onDetailTabChange(value as ServiceDetailTab)}
          className="flex min-h-0 flex-1 flex-col gap-2"
        >
          <TabsList className="h-8 w-auto shrink-0 self-start p-0.5">
            <TabsTrigger value="config" className="h-7 px-2.5 text-xs">
              {tr.svcTabConfiguration}
            </TabsTrigger>
            <TabsTrigger value="activity" className="h-7 px-2.5 text-xs">
              {tr.svcTabActivity}
            </TabsTrigger>
            <TabsTrigger value="console" className="h-7 px-2.5 text-xs">
              {tr.svcTabConsole}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="config" className="mt-0 min-h-0 flex-1 overflow-auto data-[state=inactive]:hidden">
            <ServiceConfiguration
              tr={tr}
              id={id}
              autostart={auto}
              agent={controller.agent}
              node={controller.node}
              mcp={controller.mcp}
              drive={controller.drive}
              savedAgent={controller.savedAgent}
              savedNode={controller.savedNode}
              onAutostart={setAuto}
              onAgent={controller.editAgent}
              onNode={controller.editNode}
              onMcp={controller.editMcp}
              onDrive={controller.editDrive}
            />
          </TabsContent>
          <TabsContent value="activity" className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
            <ServiceActivity tr={tr} output={output} />
          </TabsContent>
          <TabsContent value="console" className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
            <ServiceConsole
              tr={tr}
              output={output}
              logPath={logPath}
              onRefresh={onRefreshLog}
              onClear={onClearLog}
            />
          </TabsContent>
        </Tabs>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <ServiceConfiguration
            tr={tr}
            id={id}
            autostart={auto}
            agent={controller.agent}
            node={controller.node}
            mcp={controller.mcp}
            drive={controller.drive}
            savedAgent={controller.savedAgent}
            savedNode={controller.savedNode}
            onAutostart={setAuto}
            onAgent={controller.editAgent}
            onNode={controller.editNode}
            onMcp={controller.editMcp}
            onDrive={controller.editDrive}
          />
        </div>
      )}

      {tab === "config" ? (
        <footer className="mt-auto border-t border-border pt-2.5">
          {dirty ? (
            <p className="pm-svc-sheet-note m-0">
              <strong>{tr.svcUnsaved}</strong>
              {configDirty && running ? tr.svcRestartNeeded : null}
            </p>
          ) : null}
          {fault ? <p className="pm-svc-fault m-0">{fault}</p> : null}
          <div className="pm-custom-actions mt-0">
            {dirty ? (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => {
                  controller.discard(id);
                  setAuto(autostart);
                }}
              >
                {tr.svcDiscard}
              </button>
            ) : null}
            {dirty ? (
              <button type="button" className="btn pm-btn-primary" disabled={busy} onClick={() => void save()}>
                {saveLabel}
              </button>
            ) : null}
          </div>
        </footer>
      ) : null}
    </div>
  );
}