import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  applyAssistantDelta,
  applyCompleteAssistantText,
  applyResetAssistantStream,
  hydrateAgentStreamsIntoEntries,
  pruneLiveRunsForRunId,
  type AgentStreamSlice,
} from "./agentStreamState";

function baseSlice(overrides: Partial<AgentStreamSlice> = {}): AgentStreamSlice {
  return {
    activeSessionId: "chat-a",
    entries: [],
    nextId: 1,
    agentLiveRunsBySession: {},
    ...overrides,
  };
}

describe("agentStreamState", () => {
  it("opens a provisional assistant row on first delta", () => {
    const slice = baseSlice();
    const patch = applyAssistantDelta(slice, {
      runId: "run-1",
      chatSessionId: "chat-a",
      seq: 1,
      delta: "Hello",
      agentPrefix: "[agent] ",
    });
    assert.ok(patch);
    assert.equal(patch?.entries?.length, 1);
    assert.equal(patch?.entries?.[0]?.text, "[agent] Hello");
    assert.equal(patch?.entries?.[0]?.streaming, true);
    assert.equal(patch?.agentLiveRunsBySession?.["chat-a"]?.["run-1"]?.entryId, 1);
  });

  it("ignores out-of-order or duplicate seq", () => {
    const slice = baseSlice({
      entries: [{ id: 1, role: "assistant", text: "[agent] Hi", streaming: true, agentRunId: "run-1" }],
      nextId: 2,
      agentLiveRunsBySession: {
        "chat-a": {
          "run-1": { entryId: 1, lastSeq: 2, prefix: "[agent] ", text: "[agent] Hi", streaming: true },
        },
      },
    });
    assert.equal(
      applyAssistantDelta(slice, { runId: "run-1", chatSessionId: "chat-a", seq: 2, delta: "!" }),
      null,
    );
    const patch = applyAssistantDelta(slice, { runId: "run-1", chatSessionId: "chat-a", seq: 3, delta: "!" });
    assert.equal(patch?.entries?.[0]?.text, "[agent] Hi!");
  });

  it("buffers background-session deltas without touching active entries", () => {
    const slice = baseSlice({
      activeSessionId: "chat-a",
      entries: [{ id: 1, role: "user", text: "q", ts: 1 }],
      nextId: 2,
    });
    const patch = applyAssistantDelta(slice, {
      runId: "run-b",
      chatSessionId: "chat-b",
      seq: 1,
      delta: "secret",
      agentPrefix: "[x] ",
    });
    assert.equal(patch?.entries, undefined);
    assert.equal(patch?.agentLiveRunsBySession?.["chat-b"]?.["run-b"]?.text, "[x] secret");
  });

  it("hydrates buffered runs when a session loads", () => {
    const { entries, nextId } = hydrateAgentStreamsIntoEntries(
      [],
      5,
      {
        "run-1": {
          entryId: null,
          lastSeq: 2,
          prefix: "[a] ",
          text: "[a] partial",
          streaming: true,
        },
      },
    );
    assert.equal(entries.length, 1);
    assert.equal(entries[0]?.text, "[a] partial");
    assert.equal(nextId, 6);
    assert.equal(entries[0]?.id, 5);
  });

  it("reconciles streamed completion in place", () => {
    const slice = baseSlice({
      entries: [{ id: 3, role: "assistant", text: "[a] part", streaming: true, agentRunId: "run-1" }],
      nextId: 4,
      agentLiveRunsBySession: {
        "chat-a": {
          "run-1": { entryId: 3, lastSeq: 1, prefix: "[a] ", text: "[a] part", streaming: true },
        },
      },
    });
    const patch = applyCompleteAssistantText(slice, {
      runId: "run-1",
      chatSessionId: "chat-a",
      text: "[a] final answer",
    });
    assert.equal(patch?.entries?.length, 1);
    assert.equal(patch?.entries?.[0]?.text, "[a] final answer");
    assert.equal(patch?.entries?.[0]?.streaming, false);
    assert.equal(patch?.agentLiveRunsBySession?.["chat-a"], undefined);
  });

  it("keeps the streamed prefix when completion text is the body only", () => {
    const slice = baseSlice({
      entries: [{ id: 3, role: "assistant", text: "[agent] Hello", streaming: true, agentRunId: "run-1" }],
      nextId: 4,
      agentLiveRunsBySession: {
        "chat-a": {
          "run-1": { entryId: 3, lastSeq: 1, prefix: "[agent] ", text: "[agent] Hello", streaming: true },
        },
      },
    });
    const patch = applyCompleteAssistantText(slice, {
      runId: "run-1",
      chatSessionId: "chat-a",
      text: "Hello",
    });
    assert.equal(patch?.entries?.[0]?.text, "[agent] Hello");
    assert.equal(patch?.entries?.[0]?.streaming, false);
  });

  it("keeps streamed text when completion text is empty", () => {
    const slice = baseSlice({
      entries: [{ id: 3, role: "assistant", text: "[agent] Hello", streaming: true, agentRunId: "run-1" }],
      nextId: 4,
      agentLiveRunsBySession: {
        "chat-a": {
          "run-1": { entryId: 3, lastSeq: 1, prefix: "[agent] ", text: "[agent] Hello", streaming: true },
        },
      },
    });
    const patch = applyCompleteAssistantText(slice, {
      runId: "run-1",
      chatSessionId: "chat-a",
      text: "",
    });
    assert.equal(patch?.entries?.[0]?.text, "[agent] Hello");
    assert.equal(patch?.entries?.[0]?.streaming, false);
  });

  it("appends a row for buffered completion", () => {
    const slice = baseSlice({ nextId: 10 });
    const patch = applyCompleteAssistantText(slice, {
      runId: "run-2",
      chatSessionId: "chat-a",
      text: "[agent] buffered",
    });
    assert.equal(patch?.entries?.length, 1);
    assert.equal(patch?.entries?.[0]?.id, 10);
    assert.equal(patch?.entries?.[0]?.text, "[agent] buffered");
  });

  it("removes provisional row on reset (tool round / error)", () => {
    const slice = baseSlice({
      entries: [
        { id: 1, role: "user", text: "go", ts: 1 },
        { id: 2, role: "assistant", text: "[a] guess", streaming: true, agentRunId: "run-1" },
      ],
      nextId: 3,
      agentLiveRunsBySession: {
        "chat-a": {
          "run-1": { entryId: 2, lastSeq: 1, prefix: "[a] ", text: "[a] guess", streaming: true },
        },
      },
    });
    const patch = applyResetAssistantStream(slice, { runId: "run-1", chatSessionId: "chat-a", reason: "reset" });
    assert.equal(patch?.entries?.length, 1);
    assert.equal(patch?.entries?.[0]?.role, "user");
  });

  it("prunes live runs by run id across sessions", () => {
    const sessions = pruneLiveRunsForRunId(
      {
        "chat-a": { "run-1": { entryId: 1, lastSeq: 1, prefix: "", text: "x", streaming: true } },
        "chat-b": { "run-1": { entryId: null, lastSeq: 1, prefix: "", text: "y", streaming: true } },
      },
      "run-1",
    );
    assert.deepEqual(sessions, {});
  });
});
