// node --test tests/   (the column at the right, with the Todo shelf over the panel)
import test from "node:test"; import assert from "node:assert/strict";
import { columnDue, formFor, says } from "../mods/tern-tabs/column.js";
const on = { hidden: false }, off = { hidden: true };
test("with the shelf folded and no panel open the panes get the column's room", () => {
  assert.equal(columnDue(on, off, true), "hide"); assert.equal(columnDue(off, off, true), null);
});
test("the column is there for an unfolded shelf or an open panel", () => {
  assert.equal(columnDue(off, off, false), "show"); assert.equal(columnDue(on, off, false), null);
  assert.equal(columnDue(on, on, true), null); assert.equal(columnDue(on, on, false), null); assert.equal(columnDue(null, off, true), null); assert.equal(columnDue(on, null, true), null);
});
test("with the board there the shelf is beside it, so the column is only for a panel", () => {
  assert.equal(columnDue(on, off, false, true), "hide"); assert.equal(columnDue(off, off, false, true), null); assert.equal(columnDue(on, on, false, true), null);
});
test("the folded shelf's bar stays in the tab row, however narrow that is", () => {
  assert.deepEqual([900, 448, 447, 148, 147, -200].map(formFor), ["wide", "wide", "bar", "bar", "small", "small"]);
});
test("the bar says what is left, what comes first and how much of today is done", () => {
  const day = "2026-12-31", s = { open: 3, dues: ["2026-12-30", "2027-01-05"], first: "late", done: { day, n: 2 } };
  assert.deepEqual(says(s, day), { left: 3, late: true, share: 0.5, first: "late", count: "3 left" });
  assert.equal(says(s, "2027-01-01").share, 0);
  assert.deepEqual(says({ open: 0, dues: [], first: "", done: { day, n: 2 } }, day), { left: 0, late: false, share: 1, first: "", count: "All done" });
  assert.deepEqual(says(undefined, day), { left: 0, late: false, share: 0, first: "", count: "" });
});
