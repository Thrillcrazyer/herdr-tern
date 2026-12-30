// The row of a window with one tab (window.mjs): the tab, and the window's buttons. Closing the window puts the tab back
// into the main one; what runs in it goes on.
import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, machines, panes, run, setWindowTitle, spaces, theme, window } from "herdr";
import { grown, herd, herdy } from "./herd.js";
import { show } from "./detach.js";

export class OwnRow {
  constructor({ tab }, label) { this.id = tab; this.label = label; }

  /** The window stays with its tab, and goes when that is closed. */
  follow(space, tab, cx) {
    if (checking()) return;
    if (tab) { this.seen = space.machine ?? null; this.gone = null; }
    if (tab && !(space.active && tab.active) && !this.going) {
      this.going = true;
      cx.timer.after(0, () => show({ space: space.id, tab: tab.id }));
      cx.timer.after(400, (cx) => { this.going = false; cx.notify(); });
    }
    if (!tab && this.seen !== undefined && !this.gone && machines().find((m) => m.name === this.seen)?.layout === "ready") {
      const gone = this.gone = {};
      cx.timer.after(1000, () => { if (this.gone === gone) run("app.quit"); });
    }
  }

  render(cx) {
    const t = theme(), w = window(), space = spaces().find((s) => s.tabs.some((c) => c.id === this.id)), tab = space?.tabs.find((c) => c.id === this.id);
    this.follow(space, tab, cx);
    const mine = panes().filter((p) => p.tab === this.id), lead = mine.find((p) => p.program?.agent) ?? mine[0], icon = lead?.program?.icon, name = tab ? this.label(tab, lead) : "";
    if (name !== this.title && !checking()) { this.title = name; cx.timer.after(0, () => setWindowTitle(name || null)); }
    const windows = w?.platform === "windows", size = windows ? 28 : 22, stop = (_e, cx) => cx.stop_propagation();
    const button = (id, glyph, text, act) => div().id(id).size(size).flex_none().flex().items_center().justify_center().rounded(windows ? 6 : 11).when(!windows, (e) => e.bg(t.raised))
      .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).accessibility_label(text).tooltip(text).on_mouse_down("left", stop).on_click(act).child(svg(`mods/tabs/win-${glyph}.svg`).size(windows ? 16 : 14));
    return h_flex().id("own-row").size_full().pl(w?.platform === "macos" ? 84 : 16).pr(12).gap(8).items_center().text_size(12.5).text_color(t.foreground)
      .when(Boolean(icon), (e) => e.child(div().flex_none().child(herdy(icon) ? herd(herdy(icon), grown(14, tab?.status), tab?.status, t.foreground) : lead.program.tint ? svg(icon).size(14).text_color(t.foreground) : image(icon).size(14))))
      .child(div().min_w(0).truncate().font_medium().child(name))
      .when(Boolean(space), (e) => e.child(div().min_w(0).truncate().text_color(t.dim).child(space.name)))
      .when(tab?.status === "working", (e) => e.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
      .when(tab?.status === "blocked" || tab?.status === "done", (e) => e.child(div().size(6).rounded(3).flex_none().bg(t[tab.status])))
      .child(div().flex_1())
      .when(Boolean(w?.buttons), (e) => e.child(h_flex().gap(8).flex_none()
        .child(button("minimize", "min", "Minimize", () => run("window.minimize")))
        .child(button("maximize", w.maximized ? "restore" : "max", w.maximized ? "Restore" : "Maximize", () => run("window.maximize")))
        .child(button("close-window", "close", "Put the tab back", () => run("app.quit")))));
  }
}
