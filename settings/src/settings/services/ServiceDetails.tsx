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
      <header className="pm-svc-detail-head">
        <div className="pm-svc-detail-head-row">
          <div className="pm-svc-detail-copy">
            <h2 className="pm-catalog-detail-title">
              {title}
              {system ? <span className="pm-svc-detail-system"> · {system}</span> : null}
            </h2>
            <p className={`pm-svc-detail-status is-${phase}`}>
              <i className={waiting ? "is-busy" : ""} aria-hidden="true" />
              <span aria-live="polite">{phaseLabel}</span>
              <span className="pm-svc-detail-sep" aria-hidden>·</span>
              <span className="text-muted-foreground">
                {endpoint.label}: {endpoint.value}
              </span>
            </p>
            <p className="pm-catalog-detail-desc">{description}</p>
            <ServiceCommand
              tr={tr}
              lines={serviceCommandLines(id, controller.agent, controller.node, controller.mcp, controller.drive)}
            />
          </div>
          <div className="pm-svc-detail-actions">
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
          className="pm-svc-detail-tabs"
        >
          <TabsList className="pm-svc-detail-tablist">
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
          <TabsContent value="config" className="pm-svc-detail-body data-[state=inactive]:hidden">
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
          <TabsContent value="activity" className="pm-svc-detail-body is-fill data-[state=inactive]:hidden">
            <ServiceActivity tr={tr} output={output} />
          </TabsContent>
          <TabsContent value="console" className="pm-svc-detail-body is-fill data-[state=inactive]:hidden">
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
        <div className="pm-svc-detail-body">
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

      {tab === "config" && (dirty || fault) ? (
        <footer className="pm-svc-detail-foot">
          {dirty ? (
            <p className="pm-svc-sheet-note">
              <strong>{tr.svcUnsaved}</strong>
              {configDirty && running ? tr.svcRestartNeeded : null}
            </p>
          ) : null}
          {fault ? <p className="pm-svc-fault">{fault}</p> : null}
          {dirty ? (
            <div className="pm-svc-detail-foot-actions">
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
              <button type="button" className="btn pm-btn-primary" disabled={busy} onClick={() => void save()}>
                {saveLabel}
              </button>
            </div>
          ) : null}
        </footer>
      ) : null}
    </div>
  );
}