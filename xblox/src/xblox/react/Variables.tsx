import { useEffect, useRef, type CSSProperties } from "react";

import type { CommandVariableOption } from "@pm/shared/customCommands/types";
import type { ManifestLoadOptions, ManifestParamPickKind } from "@pm/shared/xblox/ManifestParamFields";
import type { BlockManifestParam } from "@pm/shared/xblox/manifest";
import {
  XbloxVariablesEditor,
  type JsonBrowserHandle,
  type JsonTreeRenderContext,
} from "@pm/shared/xblox/VariablesEditor";
import { JSONTreeWalker, type JSONTreeWalkerHandle } from "@/components/json/JSONTreeWalker";

export type VariablesProps = {
  value: string;
  error: string | null;
  onChange: (value: string) => void;
  onApply: () => void;
  canEdit: boolean;
  inputStyle?: CSSProperties;
  variableOptions?: CommandVariableOption[];
  paramByName?: Record<string, BlockManifestParam>;
  onLoadOptions?: ManifestLoadOptions;
  onPickPath?: (kind: ManifestParamPickKind) => Promise<string | undefined>;
};

function VariableJsonRichPanel({
  data,
  rootLabel,
  register,
}: {
  data: unknown;
  rootLabel: string;
  register: JsonTreeRenderContext["register"];
}) {
  const treeRef = useRef<JSONTreeWalkerHandle>(null);

  useEffect(() => {
    const handle: JsonBrowserHandle = {
      copySelection: () => treeRef.current?.copySelection(),
      getJqPath: () => treeRef.current?.getJqPath() ?? `.${rootLabel}`,
      focus: () => treeRef.current?.focus(),
    };
    register(handle);
    return () => register(null);
  }, [register, rootLabel]);

  return (
    <JSONTreeWalker
      ref={treeRef}
      data={data}
      rootLabel={rootLabel}
      compact
      footerMode="path-only"
      hideFooterCopy
      className="xblox-variables-json-tree"
    />
  );
}

export function Variables(props: VariablesProps) {
  return (
    <XbloxVariablesEditor
      {...props}
      renderJsonTree={(data, rootLabel, ctx) => (
        <VariableJsonRichPanel
          data={data}
          rootLabel={rootLabel || "value"}
          register={ctx.register}
        />
      )}
    />
  );
}
