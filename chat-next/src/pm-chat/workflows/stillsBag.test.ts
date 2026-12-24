import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderStillsBagInject, stillsBagTurnOverride } from "./stillsBag";

describe("stillsBag", () => {
  it("lists both filmstrip stills and requires reference_images", () => {
    const inject = renderStillsBagInject([
      "C:\\assets\\content.png",
      "C:\\assets\\glass1.png",
    ]);
    assert.match(inject, /content\.png/);
    assert.match(inject, /glass1\.png/);
    assert.match(inject, /reference_images/);
    assert.match(inject, /does not send its pixels/);
  });

  it("stamps inject only when two or more stills are in the bag", () => {
    assert.deepEqual(stillsBagTurnOverride("general", ["C:\\assets\\glass1.png"]), {
      id: "general",
    });
    const two = stillsBagTurnOverride("general", [
      "C:\\assets\\content.png",
      "C:\\assets\\glass1.png",
    ]);
    assert.equal(two.id, "general");
    assert.ok(two.inject);
    assert.match(two.inject, /content\.png/);
  });
});
