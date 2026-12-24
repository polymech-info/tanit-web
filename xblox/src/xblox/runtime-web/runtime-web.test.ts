import { describe, expect, it } from "vitest";

import type { BlocksFile } from "@/schema/blocks-file";
import { conditionTruthy, evaluateExpression, interpolateString, runWebXbloxDocument } from ".";

function stdoutMessages(result: Awaited<ReturnType<typeof runWebXbloxDocument>>): string[] {
  return result.events?.flatMap((event) => event.stdout ?? []) ?? [];
}

describe("web xblox runtime", () => {
  it("evaluates expressions and interpolates context paths", () => {
    const context = { score: 7, user: { name: "kim" }, numbers: [1, 2, 3] };

    expect(evaluateExpression("score + numbers[1] * 2", context)).toBe(11);
    expect(conditionTruthy("score >= 6 && user.name == \"kim\"", context)).toBe(true);
    expect(interpolateString("hello ${user.name}, score=${score}", context)).toBe("hello kim, score=7");
  });

  it("runs variables, sibling if chains, switch, loops, iterator, and skipped unsupported blocks", async () => {
    const document: BlocksFile = {
      version: 1,
      context: {
        score: 7,
        mode: "beta",
        numbers: [1, 2, 3],
      },
      roots: [
        { kind: "setVariable", name: "n", value: 0 },
        { kind: "setVariable", name: "total", expression: "score + 5" },
        { kind: "stdout", message: "total=${total}" },
        {
          kind: "if",
          condition: "score >= 9",
          consequent: [{ kind: "stdout", message: "grade A" }],
        },
        {
          kind: "elseIf",
          condition: "score >= 6",
          items: [{ kind: "stdout", message: "grade B" }],
        },
        {
          kind: "else",
          items: [{ kind: "stdout", message: "grade F" }],
        },
        {
          kind: "switch",
          variable: "mode",
          items: [
            {
              kind: "case",
              comparator: "===",
              expression: "\"alpha\"",
              consequent: [{ kind: "stdout", message: "alpha" }],
            },
            {
              kind: "case",
              comparator: "===",
              expression: "\"beta\"",
              consequent: [{ kind: "stdout", message: "beta" }],
            },
            {
              kind: "switchDefault",
              consequent: [{ kind: "stdout", message: "default" }],
            },
          ],
        },
        {
          kind: "while",
          condition: "n < 10",
          loopLimit: 20,
          items: [
            { kind: "setVariable", name: "n", expression: "n + 1" },
            { kind: "stdout", message: "tick ${n}" },
            {
              kind: "if",
              condition: "n == 3",
              consequent: [{ kind: "break" }],
            },
          ],
        },
        {
          kind: "iterator",
          input: "numbers",
          filter: ".",
          items: [{ kind: "stdout", message: "item ${CURRENT_INDEX}: ${CURRENT}" }],
        },
        { kind: "nativeOnlyBlock" },
      ],
    };

    const result = await runWebXbloxDocument(document);
    const messages = stdoutMessages(result);

    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(messages).toContain("total=12");
    expect(messages).toContain("grade B");
    expect(messages).not.toContain("grade A");
    expect(messages).not.toContain("grade F");
    expect(messages).toContain("beta");
    expect(messages).not.toContain("alpha");
    expect(messages).not.toContain("default");
    expect(messages.filter((message) => message.startsWith("tick "))).toEqual(["tick 1", "tick 2", "tick 3"]);
    expect(messages.filter((message) => message.startsWith("item "))).toEqual(["item 0: 1", "item 1: 2", "item 2: 3"]);
    expect(result.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: "nativeOnlyBlock",
        status: "skipped",
        message: "web runtime does not support nativeOnlyBlock",
      }),
    ]));
  });
});
