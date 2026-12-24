import type { ReactNode } from "react";

import { Select } from "@pm/shared/components/Select";
import { useT } from "@pm/shared/i18n/I18nContext";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  type DiagramExportOptions,
  type DiagramShowParameters,
} from "@/xblox/diagram/diagram-export-options";

function FieldRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="xblox-param-field">
      {label}
      {children}
    </label>
  );
}

export function DiagramOptionsEditor({
  draft,
  onPatch,
  lockDiagramType = false,
}: {
  draft: DiagramExportOptions;
  onPatch: (partial: Partial<DiagramExportOptions>) => void;
  lockDiagramType?: boolean;
}) {
  const t = useT();

  return (
    <Tabs defaultValue="output" className="xblox-property-tabs xblox-diagram-export-tabs">
      <TabsList className="xblox-property-tabs-list xblox-diagram-export-tabs__list">
        <TabsTrigger className="xblox-property-tabs-trigger" value="output">
          {t.xbloxDiagramTabOutput}
        </TabsTrigger>
        <TabsTrigger className="xblox-property-tabs-trigger" value="display">
          {t.xbloxDiagramTabDisplay}
        </TabsTrigger>
        <TabsTrigger className="xblox-property-tabs-trigger" value="parameters">
          {t.xbloxDiagramTabParameters}
        </TabsTrigger>
        <TabsTrigger className="xblox-property-tabs-trigger" value="links">
          {t.xbloxDiagramTabLinks}
        </TabsTrigger>
      </TabsList>

      <div className="xblox-property-editor xblox-diagram-export-editor">
        <TabsContent value="output" className="xblox-diagram-export-tabs__panel">
          {!lockDiagramType ? (
            <FieldRow label={t.xbloxDiagramType}>
              <Select
                value={draft.diagramType}
                onChange={(value) => onPatch({ diagramType: value as DiagramExportOptions["diagramType"] })}
                options={[
                  { value: "flow", label: t.xbloxDiagramTypeFlow },
                  { value: "sequence", label: t.xbloxDiagramTypeSequence },
                ]}
              />
            </FieldRow>
          ) : null}
          <FieldRow label={t.xbloxDiagramDirection}>
            <Select
              value={draft.mermaidDirection}
              onChange={(value) => onPatch({ mermaidDirection: value as DiagramExportOptions["mermaidDirection"] })}
              options={[
                { value: "TD", label: "TD" },
                { value: "LR", label: "LR" },
                { value: "BT", label: "BT" },
                { value: "RL", label: "RL" },
              ]}
            />
          </FieldRow>
          <FieldRow label={t.xbloxDiagramStylesPath}>
            <Input
              value={draft.stylesPath}
              onChange={(event) => onPatch({ stylesPath: event.target.value })}
              spellCheck={false}
            />
          </FieldRow>
        </TabsContent>

        <TabsContent value="display" className="xblox-diagram-export-tabs__panel">
          {([
            ["showArrows", t.xbloxDiagramShowArrows],
            ["showLinks", t.xbloxDiagramShowLinks],
            ["showDisabled", t.xbloxDiagramShowDisabled],
            ["showVariables", t.xbloxDiagramShowVariables],
            ["showGroups", t.xbloxDiagramShowGroups],
            ["humanizeNodeNames", t.xbloxDiagramHumanizeNames],
            ["showVariableDelimiters", t.xbloxDiagramShowVarDelimiters],
          ] as const).map(([key, label]) => (
            <label key={key} className="xblox-param-field xblox-checkbox-label">
              <input
                type="checkbox"
                checked={draft[key]}
                onChange={(event) => onPatch({ [key]: event.target.checked } as Partial<DiagramExportOptions>)}
              />
              <span>{label}</span>
            </label>
          ))}
        </TabsContent>

        <TabsContent value="parameters" className="xblox-diagram-export-tabs__panel">
          <FieldRow label={t.xbloxDiagramShowParameters}>
            <Select
              value={draft.showParameters}
              onChange={(value) => onPatch({ showParameters: value as DiagramShowParameters })}
              options={[
                { value: "none", label: t.xbloxDiagramParamsNone },
                { value: "set", label: t.xbloxDiagramParamsSet },
                { value: "all", label: t.xbloxDiagramParamsAll },
              ]}
            />
          </FieldRow>
          <label className="xblox-param-field xblox-checkbox-label">
            <input
              type="checkbox"
              checked={draft.showParametersGrouped}
              onChange={(event) => onPatch({ showParametersGrouped: event.target.checked })}
            />
            <span>{t.xbloxDiagramParamsGrouped}</span>
          </label>
          <label className="xblox-param-field xblox-checkbox-label">
            <input
              type="checkbox"
              checked={draft.showParameterValues}
              onChange={(event) => onPatch({ showParameterValues: event.target.checked })}
            />
            <span>{t.xbloxDiagramParamsValues}</span>
          </label>
          <label className="xblox-param-field xblox-checkbox-label">
            <input
              type="checkbox"
              checked={draft.expandParameters}
              onChange={(event) => onPatch({
                expandParameters: event.target.checked,
                showParameters: event.target.checked ? "all" : draft.showParameters,
              })}
            />
            <span>{t.xbloxDiagramExpandParameters}</span>
          </label>
        </TabsContent>

        <TabsContent value="links" className="xblox-diagram-export-tabs__panel">
          <FieldRow label={t.xbloxDiagramLinkStyle}>
            <Select
              value={draft.linkStyle}
              onChange={(value) => onPatch({ linkStyle: value as DiagramExportOptions["linkStyle"] })}
              options={[
                { value: "straight", label: "straight" },
                { value: "bezier", label: "bezier" },
                { value: "waypoints", label: "waypoints" },
              ]}
            />
          </FieldRow>
          <FieldRow label={t.xbloxDiagramVariableLinkStyle}>
            <Select
              value={draft.variableLinkStyle}
              onChange={(value) => onPatch({ variableLinkStyle: value as DiagramExportOptions["variableLinkStyle"] })}
              options={[
                { value: "unicode", label: "unicode" },
                { value: "arrow", label: "arrow" },
                { value: "colon", label: "colon" },
                { value: "dot", label: "dot" },
                { value: "equals", label: "equals" },
                { value: "none", label: "none" },
              ]}
            />
          </FieldRow>
          <FieldRow label={t.xbloxDiagramVariableInputStyle}>
            <Select
              value={draft.variableInputStyle}
              onChange={(value) => onPatch({ variableInputStyle: value as DiagramExportOptions["variableInputStyle"] })}
              options={[
                { value: "at", label: "at" },
                { value: "parens", label: "parens" },
                { value: "bracket", label: "bracket" },
                { value: "none", label: "none" },
              ]}
            />
          </FieldRow>
        </TabsContent>
      </div>
    </Tabs>
  );
}
