import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseCode } from "../apps/editor/src/features/editor/lib/code/parseCode";

describe("parseCode .map() validation", () => {
  it("rejects multi-statement .map() block bodies in JSX instead of rendering them as raw text", () => {
    const code = `import React from 'react';
export default function Generated() {
  const items = useTable('products');
  return (
    <div>
      {items.rows.map((p) => {
        const label = p.name;
        return <div key={p.id}><span>{label}</span></div>;
      })}
    </div>
  );
}`;
    const res = parseCode(code, [], "p", {});
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.match(res.diagnostic.message, /\.map\(\) callback in JSX must return a single element/i);
    }
  });

  it("accepts concise arrow expression .map() callbacks", () => {
    const code = `import React from 'react';
export default function Generated() {
  const items = useTable('products');
  return (
    <div>
      {items.rows.map((p) => (
        <div key={p.id}><span>{p.name}</span></div>
      ))}
    </div>
  );
}`;
    const res = parseCode(code, [], "p", {});
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.ok(res.elements.length > 0);
    }
  });
});
