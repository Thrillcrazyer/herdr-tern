// Which tabs have a window of their own (window.mjs), for the tab row of the main one: it leaves them out until their
// window closes. Herdr's `settle` puts them away for the keys, too.
import { appHome, checking, exec, notify, run, shared, spaces, watchFolder } from "herdr";

export const ASK = "tern.detach"; // shared {tab, n}: the tab's menu asks for a window
const PULL = 60; // px below the row, where letting go makes a window

/** Is the pointer out of the row far enough: below it, or past the window's edges? */
export const pulled = (at, view, row, zoom = 1) => at.y > (row + PULL) * zoom || at.x < 0 || at.y < 0 || at.x > view.width;

/** What to show when `tab` goes: the one beside it, else a tab of another space, first on the same computer. Null: there is none. */
export function instead(all, tab, out) {
  const space = all.find((s) => s.tabs.some((c) => c.id === tab)), here = space?.tabs ?? [], at = here.findIndex((c) => c.id === tab), free = (c) => c.id !== tab && !out.has(c.id);
  const near = here.slice(at + 1).find(free) ?? here.slice(0, Math.max(0, at)).findLast(free);
  if (near) return { space: space.id, tab: near.id };
  const others = all.filter((s) => s !== space && s.tabs.some(free)).sort((a, b) => Number(b.machine === space?.machine) - Number(a.machine === space?.machine));
  const s = others[0];
  return s ? { space: s.id, tab: (s.tabs.find((c) => c.active && free(c)) ?? s.tabs.find(free)).id } : null;
}

const script = () => `${appHome()}/mods/tern-tabs/window.mjs`;
async function ask(...args) {
  const r = await exec("node", [script(), ...args], { timeout: 30_000 });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || "The window didn't open");
  return r.stdout.trim() ? JSON.parse(r.stdout) : null;
}
export const show = ({ space, tab }) => { run("space.select", { id: space }); run("tab.select", { id: tab }); };

export class Windows {
  constructor(cx) {
    this.out = new Set();     // tabs with a window
    this.coming = new Set();  // those whose window is being opened
    this.asked = Date.now();
    this.last = null;         // the last tab shown here
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        let watch = null;
        try {
          const { dir } = await ask("list", appHome());
          watch = watchFolder(dir); // before it is read, so that nothing is missed
          this.take((await ask("list", appHome())).open.map((o) => o.tab), cx);
          await watch;
          await cx.sleep(50);
        } catch (e) { console.warn(`Tern windows: ${e.message}`); watch?.cancel(); await cx.sleep(10_000); }
      }
    });
  }

  has(id) { return this.out.has(id) || this.coming.has(id); }
  get gone() { return new Set([...this.out, ...this.coming]); }

  take(open, cx) {
    const now = new Set(open), mine = new Set(JSON.parse(localStorage.getItem("settled") ?? "[]")), there = new Map(spaces().flatMap((s) => s.tabs).map((c) => [c.id, c]));
    for (const id of now) if (!mine.has(id) && there.has(id)) mine.add(id); // look() puts it away
    for (const id of mine) if (!now.has(id) && !this.coming.has(id)) { if (there.get(id)?.settled) run("tab.unsettle", { id }); mine.delete(id); }
    localStorage.setItem("settled", JSON.stringify([...mine]));
    this.out = now;
    cx.notify();
  }

  /** `drop`: where on the screen it was let go. */
  detach(id, drop, cx) {
    const all = spaces(), space = all.find((s) => s.tabs.some((c) => c.id === id));
    if (!space || this.has(id)) return;
    this.coming.add(id);
    this.leave(id);
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await ask("open", JSON.stringify({ home: appHome(), tab: id, space: space.id, drop }));
        this.out.add(id);
      } catch (e) { notify({ title: "The tab has no window of its own", body: e.message, level: "error" }); }
      this.coming.delete(id);
      this.take((await ask("list", appHome())).open.map((o) => o.tab), cx);
    });
  }

  leave(id) {
    const all = spaces(), space = all.find((s) => s.active);
    if (space?.tabs.find((c) => c.active)?.id !== id) return;
    const back = this.last && !this.has(this.last.tab) && all.some((s) => s.id === this.last.space && s.tabs.some((c) => c.id === this.last.tab)) ? this.last : null;
    const to = back ?? instead(all, id, this.gone);
    if (to) show(to); else run("tab.new", { space: space.id });
  }

  /** At each drawing: `active` is the tab this window shows. */
  look(space, active, cx) {
    if (checking()) return;
    const want = shared(ASK);
    if (want?.n > this.asked) { this.asked = want.n; cx.timer.after(0, (cx) => this.detach(want.tab, null, cx)); }
    // Shown for a moment, it isn't put away any more. One that needs the person stays as it is: Herdr brought it back.
    const loose = [...this.out].filter((id) => id !== active && spaces().some((s) => s.tabs.some((c) => c.id === id && !c.settled && c.status !== "blocked")));
    if (loose.length && !this.tidying) { this.tidying = true; cx.timer.after(500, (cx) => { this.tidying = false; for (const id of loose) if (this.out.has(id)) run("tab.settle", { id }); cx.notify(); }); }
    if (!active) return;
    if (!this.has(active)) { this.last = { space: space.id, tab: active }; return; }
    // Gone to here, by its agent or its space: its window comes to the front, and this one stays where it was.
    if (this.leaving) return;
    this.leaving = true;
    cx.timer.after(0, () => { if (this.out.has(active)) ask("raise", appHome(), active).catch(() => {}); this.leave(active); });
    cx.timer.after(400, (cx) => { this.leaving = false; cx.notify(); });
  }
}
