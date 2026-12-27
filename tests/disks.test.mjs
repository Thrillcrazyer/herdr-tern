import assert from "node:assert/strict";
import { test } from "node:test";
import { stats } from "../mods/tern/bridge/stats.mjs";

test("the disks: the home folder's first, each once, with sizes that make sense", async () => {
  await stats();
  await new Promise((r) => setTimeout(r, process.platform === "win32" ? 4000 : 1000)); // the other letters come later
  const { disks } = await stats();
  assert.ok(disks.length > 0);
  assert.equal(disks[0].at, process.platform === "win32" ? process.env.USERPROFILE.slice(0, 2).toUpperCase() : "~");
  assert.equal(new Set(disks.map((d) => d.at)).size, disks.length);
  for (const d of disks) assert.ok(d.total > 0 && d.free >= 0 && d.free <= d.total);
});
