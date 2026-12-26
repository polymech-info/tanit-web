import { useState } from "react";
import { Select } from "@pm/shared/components/Select";
import { Checkbox } from "@/components/ui/checkbox";
import { formatT } from "@/i18n/I18nContext";
import type { Translation } from "@pm/shared/i18n/types";
import { CheckRow, EditorSubhead } from "../customCommands/FormControls";
import {
  PAIR_SCOPES,
  normalizeDriveLetter,
  scopeList,
  writeScope,
  type AgentServe,
  type DriveServe,
  type McpServe,
  type NodeServe,
  type ServiceId,
} from "./serviceController";
import { WinfspRequirementNote } from "../RequirementLinkNote";

const SCOPE_LABEL = {
  chat: "svcScopeChat",
  files: "svcScopeFiles",
  tools: "svcScopeTools",
  audio: "svcScopeAudio",
} as const;

export function ServiceConfiguration({
  tr,
  id,
  autostart,
  agent,
  node,
  mcp,
  drive,
  savedAgent,
  savedNode,
  onAutostart,
  onAgent,
  onNode,
  onMcp,
  onDrive,
}: {
  tr: Translation;
  id: ServiceId;
  autostart: boolean;
  agent: AgentServe;
  node: NodeServe;
  mcp: McpServe;
  drive: DriveServe;
  savedAgent: AgentServe;
  savedNode: NodeServe;
  onAutostart: (on: boolean) => void;
  onAgent: (patch: Partial<AgentServe>) => void;
  onNode: (patch: Partial<NodeServe>) => void;
  onMcp: (patch: Partial<McpServe>) => void;
  onDrive: (patch: Partial<DriveServe>) => void;
}) {
  const bound = id === "node" ? savedNode.boundPort : id === "agent" ? savedAgent.boundPort : 0;
  const network = id === "agent" && !savedAgent.lan
    ? tr.svcOff
    : bound > 0
      ? formatT(tr.svcTlsShort, bound)
      : tr.svcNotActive;

  return (
    <div className="grid max-w-[520px] gap-0.5">
      <EditorSubhead title={tr.svcGeneral} />
      <CheckRow
        label={tr.svcAutostart}
        description={tr.svcStartWhen}
        checked={autostart}
        onChange={onAutostart}
      />
      {id === "drive" ? (
        <>
          <WinfspRequirementNote text={tr.svcDriveWinfspNote} linkLabel={tr.svcDriveWinfspLink} />
          <EditorSubhead title={tr.svcDriveMount} />
          <div className="pm-row">
            <label htmlFor="pm-svc-drive-letter">{tr.svcDriveLetter}</label>
            <input
              id="pm-svc-drive-letter"
              className="max-w-[4.5rem] uppercase"
              maxLength={2}
              value={drive.letter}
              onChange={(event) => onDrive({ letter: normalizeDriveLetter(event.target.value) })}
            />
          </div>
          <p className="pm-bound m-0 text-muted-foreground">{tr.svcDriveLetterHelp}</p>
          <CheckRow
            label={tr.svcDriveHome}
            description={tr.svcDriveHomeHelp}
            checked={drive.home}
            onChange={(home) => onDrive({ home })}
          />
          {drive.home ? (
            <>
              <div className="pm-row">
                <label htmlFor="pm-svc-drive-home-letter">{tr.svcDriveHomeLetter}</label>
                <input
                  id="pm-svc-drive-home-letter"
                  className="max-w-[4.5rem] uppercase"
                  maxLength={2}
                  value={drive.homeLetter}
                  onChange={(event) => onDrive({ homeLetter: event.target.value })}
                />
              </div>
              <p className="pm-bound m-0 text-muted-foreground">{tr.svcDriveHomeLetterHelp}</p>
            </>
          ) : null}
          <div className="pm-row">
            <label htmlFor="pm-svc-drive-log-level">{tr.cmdLblLogLevel}</label>
            <Select
              id="pm-svc-drive-log-level"
              value={drive.logLevel || "info"}
              onChange={(logLevel) => onDrive({ logLevel })}
              options={[
                { value: "trace", label: tr.cmdOptLogLevelTrace },
                { value: "debug", label: tr.cmdOptLogLevelDebug },
                { value: "info", label: tr.cmdOptLogLevelInfo },
                { value: "warn", label: tr.cmdOptLogLevelWarn },
                { value: "error", label: tr.cmdOptLogLevelError },
                { value: "critical", label: tr.cmdOptLogLevelCritical },
                { value: "off", label: tr.cmdOptLogLevelOff },
              ]}
            />
          </div>
          <p className="pm-bound m-0 text-muted-foreground">{tr.svcDriveLogLevelHelp}</p>
        </>
      ) : null}
      {id !== "ipc" && id !== "drive" ? (
        <>
          <EditorSubhead title={tr.svcNetwork} />
          {id === "agent" ? (
            <div className="pm-row">
              <label>{tr.svcAgentHost}</label>
              <input value={agent.host} onChange={(event) => onAgent({ host: event.target.value })} />
            </div>
          ) : null}
          {id === "mcp" ? (
            <>
              <div className="pm-row">
                <label>{tr.svcMcpHost}</label>
                <input value={mcp.host} onChange={(event) => onMcp({ host: event.target.value })} />
              </div>
              <div className="pm-row">
                <label>{tr.svcMcpPort}</label>
                <input
                  inputMode="numeric"
                  value={String(mcp.port)}
                  onChange={(event) => onMcp({ port: Number(event.target.value) || 0 })}
                />
              </div>
            </>
          ) : (
            <PortPair
              tr={tr}
              http={id === "node" ? node.port : agent.port}
              tls={id === "node" ? node.lanPort : agent.lanPort}
              onHttp={(port) => (id === "node" ? onNode({ port }) : onAgent({ port }))}
              onTls={(lanPort) => (id === "node" ? onNode({ lanPort }) : onAgent({ lanPort }))}
            />
          )}
          {id === "node" ? (
            <CheckRow
              label={tr.svcNodeRemoteInput}
              description={tr.svcNodeRemoteInputHelp}
              checked={node.remoteInput}
              onChange={(remoteInput) => onNode({ remoteInput })}
            />
          ) : null}
          {id === "agent" ? (
            <CheckRow
              label={tr.svcAgentLan}
              checked={agent.lan}
              onChange={(value) => onAgent({ lan: value })}
            />
          ) : null}
          {id !== "mcp" ? (
            <p className="pm-bound">
              {tr.svcBoundPort}
              <strong>{network}</strong>
            </p>
          ) : null}
        </>
      ) : null}
      {id === "agent" ? (
        <details className="pm-svc-advanced">
          <summary>{tr.svcAdvanced}</summary>
          <KeyField
            tr={tr}
            value={agent.serveKey}
            configured={!!agent.serveKeyConfigured}
            onChange={(serveKey) => onAgent({ serveKey, serveKeyConfigured: false })}
          />
          <EditorSubhead title={tr.svcAgentScopes} />
          <div className="pm-scope-checks">
            {PAIR_SCOPES.map((scope) => (
              <div key={scope} className="pm-scope-check">
                <Checkbox
                  id={`pm-agent-scope-${scope}`}
                  checked={scopeList(agent.scopes).includes(scope)}
                  onCheckedChange={(value) => onAgent({ scopes: writeScope(agent.scopes, scope, value === true) })}
                />
                <label htmlFor={`pm-agent-scope-${scope}`}>{tr[SCOPE_LABEL[scope]]}</label>
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}

function PortPair({
  tr,
  http,
  tls,
  onHttp,
  onTls,
}: {
  tr: Translation;
  http: number;
  tls: number;
  onHttp: (port: number) => void;
  onTls: (port: number) => void;
}) {
  return (
    <div className="pm-port-pair">
      <label>
        {tr.svcNodeHttp}
        <input inputMode="numeric" value={String(http)} onChange={(event) => onHttp(Number(event.target.value) || 0)} />
        <small>{tr.svcHttpHint}</small>
      </label>
      <label>
        {tr.svcNodeTls}
        <input inputMode="numeric" value={tls ? String(tls) : ""} onChange={(event) => onTls(Number(event.target.value) || 0)} />
        <small>{tr.svcTlsHint}</small>
      </label>
    </div>
  );
}

function KeyField({
  tr,
  value,
  configured,
  onChange,
}: {
  tr: Translation;
  value: string;
  configured: boolean;
  onChange: (value: string) => void;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="pm-row">
      <label>{tr.svcAgentKey}</label>
      <div className="min-w-0">
        <input
          type={shown ? "text" : "password"}
          autoComplete="off"
          value={value}
          placeholder={configured && !value ? tr.svcKeySaved : tr.svcKeyNew}
          onChange={(event) => onChange(event.target.value)}
        />
        <div className="pm-custom-picker-row">
          <button type="button" className="btn" onClick={() => setShown((prev) => !prev)}>
            {shown ? tr.svcHide : tr.svcReveal}
          </button>
          <button type="button" className="btn" onClick={() => { setShown(true); onChange(""); }}>{tr.svcReplace}</button>
        </div>
      </div>
    </div>
  );
}