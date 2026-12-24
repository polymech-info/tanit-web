import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { ViewerLocateRequest } from "@pm/shared/viewer/locate";

import {
  clampViewerTextRangeToContent,
  normalizeViewerWindowsPath,
  sanitizeViewerLocateRequest,
  viewerLocateRequestKey,
  viewerTextPositionToOffset,
} from "./useViewerLocate";

const textRequest = (startLine = 2, startColumn = 3, endLine = 4, endColumn = 5): ViewerLocateRequest => ({
  requestId: "locate-1",
  targetPath: "C:/Work/file.txt",
  primary: {
    kind: "text",
    range: {
      start: { line: startLine, column: startColumn },
      end: { line: endLine, column: endColumn },
    },
  },
});

describe("useViewerLocate pure utilities", () => {
  it("sanitizes canonical text and PDF requests", () => {
    assert.deepEqual(sanitizeViewerLocateRequest(textRequest()), textRequest());
    assert.deepEqual(sanitizeViewerLocateRequest({
      primary: { kind: "pdf", page: 7, search: "gear ratio" },
      mode: "search-all",
      side: "current",
    }), {
      primary: { kind: "pdf", page: 7, search: "gear ratio" },
      mode: "search-all",
      side: "current",
    });
    assert.deepEqual(sanitizeViewerLocateRequest({
      primary: { kind: "media", startSeconds: 90, endSeconds: 120 },
    }), {
      primary: { kind: "media", startSeconds: 90, endSeconds: 120 },
    });
  });

  it("rejects invalid and reversed primary ranges", () => {
    assert.equal(sanitizeViewerLocateRequest(textRequest(4, 5, 2, 3)), null);
    assert.equal(sanitizeViewerLocateRequest({
      primary: { kind: "pdf", page: 0 },
    } as ViewerLocateRequest), null);
    assert.equal(sanitizeViewerLocateRequest({
      primary: { kind: "media", startSeconds: -1 },
    } as ViewerLocateRequest), null);
    assert.equal(sanitizeViewerLocateRequest({
      primary: { kind: "text", range: { start: { line: 1, column: 0 }, end: { line: 1, column: 2 } } },
    } as ViewerLocateRequest), null);
  });

  it("drops invalid highlights and caps accepted highlights", () => {
    const highlights = Array.from({ length: 300 }, (_, index) => ({
      kind: "text" as const,
      range: {
        start: { line: index + 1, column: 1 },
        end: { line: index + 1, column: 2 },
      },
    }));
    highlights[1] = {
      kind: "text",
      range: { start: { line: 3, column: 1 }, end: { line: 2, column: 1 } },
    };
    const sanitized = sanitizeViewerLocateRequest({ ...textRequest(), highlights });
    assert.equal(sanitized?.highlights?.length, 255);
    assert.equal(sanitized?.highlights?.some((item) =>
      item.kind === "text" && item.range.start.line === 3 && item.range.end.line === 2), false);
  });

  it("normalizes Windows path identity and stable request keys", () => {
    assert.equal(
      normalizeViewerWindowsPath("\\\\?\\C:\\Work\\.\\docs\\..\\FILE.txt\\"),
      "c:\\work\\file.txt",
    );
    assert.equal(
      normalizeViewerWindowsPath("\\\\?\\UNC\\Server\\Share\\Folder\\..\\file.txt"),
      "\\\\server\\share\\file.txt",
    );
    assert.equal(
      viewerLocateRequestKey("C:/WORK/file.txt", textRequest()),
      viewerLocateRequestKey("c:\\work\\.\\file.txt", textRequest()),
    );

    const withoutId = textRequest();
    delete withoutId.requestId;
    const reordered = {
      primary: withoutId.primary,
      targetPath: withoutId.targetPath,
    };
    assert.equal(
      viewerLocateRequestKey("C:/work/file.txt", withoutId),
      viewerLocateRequestKey("C:/work/file.txt", reordered),
    );
  });

  it("maps and clamps UTF-16 text positions across emoji and CRLF", () => {
    const content = "one\r\n🙂two\nlast";
    assert.equal(viewerTextPositionToOffset(content, { line: 2, column: 1 }), 5);
    assert.equal(viewerTextPositionToOffset(content, { line: 2, column: 3 }), 7);
    assert.deepEqual(clampViewerTextRangeToContent(content, {
      start: { line: 99, column: 99 },
      end: { line: 1, column: 1 },
    }), {
      start: { line: 3, column: 5 },
      end: { line: 3, column: 5 },
    });
  });
});
