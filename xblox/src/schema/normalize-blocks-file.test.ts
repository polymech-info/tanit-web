import { describe, expect, it } from "vitest";

import {
  collectStableBlockIds,
  normalizeBlocksFile,
  regenerateBlockIds,
} from "./normalize-blocks-file";

describe("normalizeBlocksFile", () => {
  it("backfills unique kind-prefixed IDs through nested trees", () => {
    const result = normalizeBlocksFile({
      version: 1,
      roots: [{
        kind: "for",
        id: "semantic-label",
        items: [
          { kind: "log" },
          { kind: "log", blockId: "log-existing" },
          { kind: "log", blockId: "log-existing" },
        ],
      }],
    });

    const root = result.document.roots[0] as unknown as Record<string, unknown>;
    const children = root.items as Array<Record<string, unknown>>;
    expect(result.document.version).toBe(2);
    expect(root.blockId).toMatch(/^for-/);
    expect(root.id).toBe("semantic-label");
    expect(children[0].blockId).toMatch(/^log-/);
    expect(children[1].blockId).toBe("log-existing");
    expect(children[2].blockId).not.toBe("log-existing");
    expect(collectStableBlockIds(result.document.roots).size).toBe(4);
  });

  it("rewrites legacy producer paths after assigning IDs", () => {
    const result = normalizeBlocksFile({
      version: 1,
      roots: [
        { kind: "for", items: [{ kind: "setVariable" }] },
        {
          kind: "log",
          bindings: {
            message: {
              kind: "blockOutput",
              blockId: "0/items/0",
              output: "result",
            },
          },
        },
      ],
    });

    const producer = (result.document.roots[0] as unknown as {
      items: Array<{ blockId?: string }>;
    }).items[0];
    const binding = result.document.roots[1].bindings?.message as
      | Record<string, unknown>
      | undefined;
    expect(binding?.blockId).toBe(producer?.blockId);
    expect(result.diagnostics.some((entry) =>
      entry.code === "rewritten_path_binding")).toBe(true);
  });

  it("regenerates pasted subtree IDs and remaps internal bindings", () => {
    const source = normalizeBlocksFile({
      version: 1,
      roots: [{
        kind: "group",
        items: [
          { kind: "fsExists" },
          {
            kind: "log",
            bindings: {
              message: {
                kind: "blockOutput",
                blockId: "0/items/0",
                output: "result",
              },
            },
          },
        ],
      }],
    }).document.roots;
    const sourceItems = (source[0] as unknown as {
      items: Array<{ blockId?: string; bindings?: Record<string, unknown> }>;
    }).items;
    const pasted = regenerateBlockIds(source, collectStableBlockIds(source));
    const pastedItems = (pasted[0] as unknown as {
      items: Array<{ blockId?: string; bindings?: Record<string, unknown> }>;
    }).items;
    const originalProducer = sourceItems[0].blockId;
    const pastedProducer = pastedItems[0].blockId;
    const pastedBinding = pastedItems[1].bindings?.message as
      | Record<string, unknown>
      | undefined;

    expect(pasted[0].blockId).not.toBe(source[0].blockId);
    expect(pastedProducer).not.toBe(originalProducer);
    expect(pastedBinding?.blockId).toBe(pastedProducer);
  });
});
