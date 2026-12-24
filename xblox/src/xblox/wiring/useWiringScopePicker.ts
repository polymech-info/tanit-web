import { useCallback, useState } from "react";
import type { BlockNode } from "@/schema/blocks-file";
import { getBlockAtPath } from "@/xblox/react/BlockModel";
import { parseScopeVariableRef, setBlockStoreAs, setParamScopeReference } from "./mutateBindings";
import { scopeVariableNodeId } from "./scopeVariables";
import type { WiringProjection } from "./types";
import {
  parseWiringInputParam,
  parseWiringOutputSlot,
} from "./wiringConnection";

export type ScopePickerRequest = {
  direction: "input" | "output";
  blockPath: string;
  portId: string;
  param?: string;
  paramKind?: string;
  outputSlot?: string;
  portLabel?: string;
  initialPickedName?: string | null;
};

export function useWiringScopePicker({
  blocks,
  projection,
  commitBlocks,
  onSelectPath,
  onScopeEntered,
}: {
  blocks: BlockNode[];
  projection: WiringProjection;
  commitBlocks: (next: BlockNode[]) => void;
  onSelectPath?: (path: string | null) => void;
  onScopeEntered?: (scopeId: string, returnBlockPath: string) => void;
}) {
  const [scopePickerRequest, setScopePickerRequest] = useState<ScopePickerRequest | null>(null);

  const openScopePicker = useCallback((blockPath: string, portId: string) => {
    const node = projection.nodes.find((entry) => entry.path === blockPath);
    const inputParam = parseWiringInputParam(portId);
    const outputSlot = parseWiringOutputSlot(portId);

    if (inputParam) {
      const port = node?.inputs.find((entry) => entry.id === portId || entry.param === inputParam);
      const binding = port?.binding;
      const block = getBlockAtPath(blocks, blockPath);
      const record = block && typeof block === "object" && !Array.isArray(block)
        ? block as Record<string, unknown>
        : null;
      const paramKind = port?.kind ?? "string";
      const initialPickedName = binding?.kind === "scopeVariable"
        ? (binding.variable ?? binding.name ?? null)
        : parseScopeVariableRef(record?.[inputParam], paramKind);
      setScopePickerRequest({
        direction: "input",
        blockPath,
        portId,
        param: inputParam,
        paramKind,
        portLabel: port?.label ?? inputParam,
        initialPickedName,
      });
    } else if (outputSlot) {
      const port = node?.outputs.find((entry) => entry.id === portId || entry.slot === outputSlot);
      const block = getBlockAtPath(blocks, blockPath);
      const record = block && typeof block === "object" && !Array.isArray(block)
        ? block as Record<string, unknown>
        : null;
      const storeAs = typeof record?.storeAs === "string" ? record.storeAs.trim() : "";
      const initialPickedName = storeAs || port?.exportName || null;
      setScopePickerRequest({
        direction: "output",
        blockPath,
        portId,
        outputSlot,
        portLabel: port?.label ?? outputSlot,
        initialPickedName,
      });
    } else {
      return;
    }

    onSelectPath?.(blockPath);
  }, [blocks, onSelectPath, projection.nodes]);

  const confirmScopePicker = useCallback((variableName: string) => {
    const request = scopePickerRequest;
    if (!request) return;

    if (request.direction === "output") {
      const next = setBlockStoreAs(blocks, request.blockPath, variableName);
      commitBlocks(next);
      setScopePickerRequest(null);
      onSelectPath?.(request.blockPath);
      return;
    }

    const param = request.param;
    if (!param) return;

    const next = setParamScopeReference(
      blocks,
      request.blockPath,
      param,
      variableName,
      request.paramKind,
    );
    commitBlocks(next);

    const scopeId = scopeVariableNodeId(variableName);
    setScopePickerRequest(null);
    onScopeEntered?.(scopeId, request.blockPath);
    onSelectPath?.(request.blockPath);
  }, [blocks, commitBlocks, onScopeEntered, onSelectPath, scopePickerRequest]);

  return {
    scopePickerRequest,
    setScopePickerRequest,
    openScopePicker,
    confirmScopePicker,
  };
}
