// ha-* charter: no filled button. Every button of the cards (and of their popups) has a see-through face with an
// outline at rest; only hover tints it, lightly. Tabs, status chips and buttons over an illustration are not checked.
import assert from "node:assert/strict";
import { test } from "node:test";
import { source } from "./source.mjs";

// The selectors of the buttons concerned.
const BUTTONS = /(^|[\s,])(button|#cbtn|#btn)(?=[\s,:.]|$)/;
// Left out: buttons over an illustration (frosted face) and the like.
const EXCLUDE = /\.banner/;
const rules = [...source.matchAll(/([^{}`;]*)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.replace(/^[\s\S]*\*\//, "").trim(), body }));
const ofButtons = rules.filter((r) => BUTTONS.test(r.sel) && !EXCLUDE.test(r.sel) && !/:hover|:focus|::|@/.test(r.sel));

test("charter: no filled button, at rest or active, in the cards and their popups", () => {
  assert.ok(ofButtons.length, "button rules found");
  for (const { sel, body } of ofButtons) {
    const bg = body.match(/(?:^|[;\s])background(?:-color)?:\s*([^;]+)/);
    if (bg) assert.match(bg[1].trim(), /^(transparent|none)$/, `${sel} is filled: ${bg[1]}`);
  }
});

test("charter: buttons hover with a light accent tint, never a filled face", () => {
  for (const { sel, body } of rules.filter((r) => BUTTONS.test(r.sel) && !EXCLUDE.test(r.sel) && /:hover/.test(r.sel))) {
    const bg = body.match(/background(?:-color)?:\s*color-mix\(in srgb, [^)]*?\) (\d+)%/);
    if (bg) assert.ok(Number(bg[1]) <= 8, `${sel}: ${bg[1]} %`);
  }
});
