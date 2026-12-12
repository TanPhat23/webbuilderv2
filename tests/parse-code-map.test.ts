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

  it("desugars nested JSX ternaries with .map() instead of rendering raw code text", () => {
    const code = `import React from 'react';
export default function Generated() {
  const products = useTable('products');
  return (
    <div>
      {products.loading && products.rows.length === 0 ? (
        <div>Loading...</div>
      ) : products.rows.length === 0 ? (
        <div>No products match your filter.</div>
      ) : (
        <div>
          {products.rows.map((p) => (
            <div key={p.id}><span>{p.name}</span></div>
          ))}
        </div>
      )}
    </div>
  );
}`;
    const res = parseCode(code, [], "p", {});
    assert.equal(res.ok, true);
    if (res.ok) {
      const hasRawTernaryText = res.elements.some((el) =>
        (el.content ?? "").includes("products.loading && products.rows.length === 0 ?"),
      );
      assert.equal(hasRawTernaryText, false);
    }
  });

  it("rejects JSX ternaries returning text fragments instead of rendering raw code text", () => {
    const code = `import React, { useState } from 'react';
export default function Generated() {
  const [added, setAdded] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setAdded(!added)}>
        {added ? <>Added</> : <>Add to Cart</>}
      </button>
    </div>
  );
}`;
    const res = parseCode(code, [], "p", {});
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.match(res.diagnostic.message, /text fragments|separate \{cond && <El \/>\}/i);
    }
  });

  it("rejects fixed inset-0 overlay divs in favor of Drawer or Dialog", () => {
    const code = `import React, { useState } from 'react';
export default function Generated() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      {open && <div className="fixed inset-0 z-50 bg-black/40"><div>Cart</div></div>}
    </div>
  );
}`;
    const res = parseCode(code, [], "p", {});
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.match(res.diagnostic.message, /fixed inset-0.*<Drawer/i);
    }
  });
});
