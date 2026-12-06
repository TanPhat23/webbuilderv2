import assert from "node:assert/strict";
import { test } from "node:test";
import { parseFigmaUrl } from "../apps/editor/src/features/editor/lib/figma/parseFigmaUrl";

test("parses design and file links with dashed node ids", () => {
  assert.deepEqual(parseFigmaUrl("https://www.figma.com/design/AbCdEf123456/My-File?node-id=12-34&t=x"), {
    ok: true,
    target: { fileKey: "AbCdEf123456", nodeId: "12:34" },
  });
  assert.deepEqual(parseFigmaUrl("  https://figma.com/file/AbCdEf123456/x?node-id=1%3A2  "), {
    ok: true,
    target: { fileKey: "AbCdEf123456", nodeId: "1:2" },
  });
});

test("uses the branch key for branch links", () => {
  const r = parseFigmaUrl("https://www.figma.com/design/MainKey123456/branch/BranchKey1234/File?node-id=5-6");
  assert.deepEqual(r, { ok: true, target: { fileKey: "BranchKey1234", nodeId: "5:6" } });
});

test("accepts instance node ids", () => {
  const r = parseFigmaUrl("https://www.figma.com/design/AbCdEf123456/x?node-id=I1-2%3B3-4");
  assert.deepEqual(r, { ok: true, target: { fileKey: "AbCdEf123456", nodeId: "I1:2;3:4" } });
});

test("rejects non-Figma links and links without a node", () => {
  for (const bad of ["not a url", "http://www.figma.com/design/AbCdEf123456/x?node-id=1-2", "https://figma.com.evil.test/design/AbCdEf123456/x?node-id=1-2", "https://www.figma.com/community/file/123"]) {
    const r = parseFigmaUrl(bad);
    assert.equal(r.ok, false, bad);
  }
  const noNode = parseFigmaUrl("https://www.figma.com/design/AbCdEf123456/x");
  assert.deepEqual(noNode, { ok: false, error: "Select a frame in Figma, then use Copy link to selection." });
});
