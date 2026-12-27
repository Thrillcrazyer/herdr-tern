// The Resource panel at the right: every computer beside the others, and the graphs of the one that is chosen.
import { div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { layout, spaces, settings, window as win, checking } from "herdr";
import { MOD } from "./api.js";
import { darkGround, mono, sideTheme, spinner, tint } from "./ui.js";
import { gb } from "./widgets.js";
import { book, command, gather, largest, names, survey, tops, watching } from "./meters.js";

const SPANS = [[5, "5 min"], [15, "15 min"], [60, "1 h"]];
const KINDS = [["cpu", "CPU"], ["mem", "Memory"], ["gpu", "GPU"], ["vram", "VRAM"], ["down", "Down"], ["up", "Up"]];
const pct = (v) => (v == null ? "–" : `${Math.round(v)}%`);
const speed = (v) => (v == null ? "–" : v >= 1e9 ? `${(v / 1e9).toFixed(1)} GB/s` : v >= 1e6 ? `${(v / 1e6).toFixed(1)} MB/s` : v >= 1e3 ? `${Math.round(v / 1e3)} KB/s` : `${Math.round(v)} B/s`);
const isRate = (k) => k === "down" || k === "up";
const clean = (v) => { const p = 10 ** Math.floor(Math.log10(Math.max(v, 1))); return [1, 2, 5, 10].map((m) => m * p).find((m) => m >= v) ?? 10 * p; };
const label = (name) => name || "This computer";
const since = (s) => (s >= 86400 ? `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h` : s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}m`);
// Two series at most in one graph; checked for color blindness on Herdr's light and dark themes.
const hues = () => (!darkGround() ? ["#1d7479", "#d94f00"] : ["#85ced1", "#ff5f00"]);

function shows(node = layout(), on = true) {
  if (!node || typeof node !== "object") return false;
  const here = on && !node.hidden;
  if (node.content?.mod === MOD && node.content?.props?.view === "machines") return here;
  return (node.children ?? []).some((c) => shows(c, here && (node.type !== "stack" || node.active === c.id)));
}

/** A series as runs of [x, y]: one point for two pixels, broken where nobody looked. */
function runs(points, get, from, to, w, h, max) {
  const out = [];
  let run = null, last = 0, bin = -1, sum = 0, n = 0;
  const put = () => { if (n) run.push([bin * 2, h - 1 - (h - 2) * Math.min(1, sum / n / max)]); sum = n = 0; };
  for (const p of points) {
    const v = get(p);
    if (v == null || p.at < from - 60_000) continue;
    const b = Math.max(0, Math.floor((p.at - from) / (to - from) * w / 2));
    if (!run || p.at - last > 100_000) { if (run) put(); run = []; out.push(run); bin = b; } else if (b !== bin) { put(); bin = b; }
    sum += v; n++; last = p.at;
  }
  if (run) put();
  return out.filter((r) => r.length);
}

export class MachinesView {
  constructor(_p, cx) {
    this.width = 368;
    this.span = 5;
    this.kind = "cpu";
    this.list = "cores";
    this.chosen = null; // null: the shown space's computer
    this.hover = null; // {at}: the time under the pointer, on every graph at once
    this.open = null; // the program that is unfolded: {key, pid, command}
    if (checking()) return;
    cx.timer.every(500, (cx) => {
      if (!win()?.visible || !shows()) return;
      const name = this.name();
      watching(name);
      gather();
      survey(name);
      const stamp = [...book].map(([k, b]) => `${k}${b.at}${b.error ?? ""}`).join() + name + tops.get(name)?.at;
      // Many computers answer one after the other: they are drawn together, once a second.
      const old = Date.now() - (this.drawn ?? 0);
      if ((stamp !== this.told && (old > 950 || name !== this.toldOf)) || old > 5000) { this.told = stamp; this.toldOf = name; this.drawn = Date.now(); cx.notify(); }
    });
  }

  onScreen() { return shows(); }
  topic() { return this.name(); }
  reads() { return JSON.stringify([names(), this.name(), shows()]); }

  name() { const all = names(), now = spaces().find((s) => s.active)?.machine ?? ""; return this.chosen != null && all.includes(this.chosen) ? this.chosen : all.includes(now) ? now : ""; }
  near(points) { return this.hover ? points.reduce((a, p) => (!a || Math.abs(p.at - this.hover.at) < Math.abs(a.at - this.hover.at) ? p : a), null) : null; }

  seg(t, id, list, value, pick) {
    return h_flex().p(2).gap(1).flex_none().rounded(8).bg(t.background).children(list.map(([v, text]) => div().id(`${id}-${v}`).h(20).px(7).flex().items_center().rounded(6).cursor_pointer().text_size(11)
      .bg(v === value ? t.selected : "#00000000").text_color(v === value ? t.foreground : t.dim).hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { pick(v); cx.notify(); }).child(text)));
  }

  lines(points, series, from, to, w, h, max) {
    const el = div().absolute().top(0).left(0).w(w).h(h);
    series.forEach(([get, color]) => runs(points, get, from, to, w, h, max).forEach((r) => {
      if (r.length === 1) return el.child(div().absolute().left(Math.max(0, r[0][0] - 2)).top(Math.max(0, r[0][1] - 2)).size(4).rounded(2).bg(color));
      if (series.length === 1) {
        const f = PathBuilder.fill().move_to(r[0][0], h);
        r.forEach(([x, y]) => f.line_to(x, y));
        el.child(window.paint_path(f.line_to(r.at(-1)[0], h).close().build(), tint(color, "24")).absolute().top(0).left(0).size_full());
      }
      const s = PathBuilder.stroke(w < 160 ? 1.5 : 2).move_to(r[0][0], r[0][1]);
      r.slice(1).forEach(([x, y]) => s.line_to(x, y));
      el.child(window.paint_path(s.build(), color).absolute().top(0).left(0).size_full());
    }));
    return el;
  }

  /** A graph with its title, the values now (or under the pointer), and what else there is to say. */
  graph(t, id, title, points, series, { max = 100, fmt = pct, note = null, tip = null } = {}) {
    const w = Math.max(120, this.width - 44), h = 66, to = Date.now(), from = to - this.span * 60_000, shown = points.filter((p) => p.at >= from);
    const at = this.near(shown), p = at ?? points.at(-1), hue = hues();
    const top = max ?? clean(Math.max(1000, ...shown.flatMap((x) => series.map(([, get]) => get(x) ?? 0))));
    const x = at ? Math.max(0, Math.min(w - 1, (at.at - from) / (to - from) * w)) : null;
    return v_flex().flex_none().p(10).gap(7).rounded(10).bg(t.surface).border_1().border_color(t.border)
      .child(h_flex().gap(8).items_center().text_size(12).child(div().id(`t-${id}`).flex_1().min_w(0).truncate().font_medium().tooltip(tip ?? title).child(title))
        .when(Boolean(at), (e) => e.child(div().flex_none().text_size(11).text_color(t.dim).child(new Date(at.at).toLocaleTimeString())))
        .children(series.map(([name, get], i) => h_flex().gap(5).items_center().flex_none().when(series.length > 1, (e) => e.child(div().w(8).h(3).rounded(2).bg(hue[i])).child(div().text_size(11).text_color(t.dim).child(name)))
          .child(div().font_medium().child(p ? fmt(get(p)) : "–")))))
      .child(div().id(`g-${id}`).relative().w(w).h(h).overflow_hidden()
        .on_mouse_move((e, cx) => { const px = e.local_position.x / (settings()?.zoom ?? 1); this.hover = { at: from + px / w * (to - from) }; cx.notify(); })
        .on_hover((on, cx) => { if (!on) { this.hover = null; cx.notify(); } })
        .children([0, 0.5, 1].map((k) => div().absolute().left(0).right(0).top(Math.min(h - 1, h * k)).h(1).bg(tint(t.foreground, "14"))))
        .child(this.lines(shown, series.map(([, get], i) => [get, hue[i]]), from, to, w, h, top))
        .when(max == null, (e) => e.child(div().absolute().left(0).top(2).text_size(10).text_color(t.dim).child(fmt(top))))
        .when(x != null, (e) => e.child(div().absolute().left(x).top(0).w(1).h(h).bg(t.muted))))
      .when(Boolean(note), (e) => e.child(div().text_size(11.5).text_color(t.muted).whitespace_normal().child(note)));
  }

  row(t, name, top) {
    const b = book.get(name), p = b?.points.at(-1), on = this.name() === name, k = this.kind, to = Date.now(), from = to - this.span * 60_000, v = p?.[k], room = Math.max(50, this.width - 226), hot = !isRate(k) && v >= 90;
    return h_flex().id(`m-${name}`).h(34).flex_none().px(8).gap(8).items_center().rounded(8).cursor_pointer().bg(on ? t.selected : "#00000000").hover((s) => s.bg(on ? t.selected : t.hover)).opacity(b?.error && p ? 0.5 : 1)
      .on_click((_e, cx) => { this.chosen = name; this.hover = this.open = null; cx.notify(); })
      .child(div().id(`mn-${name}`).w(100).flex_none().truncate().text_size(12.5).text_color(on ? t.foreground : t.muted).tooltip(b?.error ? `${label(name)}: ${b.error}` : label(name)).child(label(name)))
      .child(div().relative().w(room).h(22).flex_none().overflow_hidden().child(div().absolute().left(0).right(0).bottom(0).h(1).bg(tint(t.foreground, "14"))).when(Boolean(p), (e) => e.child(this.lines(b.points.filter((x) => x.at >= from), [[(x) => x[k], hues()[0]]], from, to, room, 22, top))))
      .child(div().flex_1().min_w(0).text_right().text_size(12).font_medium().text_color(hot ? t.blocked : p ? t.foreground : t.dim).child(!p ? (b?.error ? "Offline" : "…") : v == null ? "None" : isRate(k) ? speed(v) : pct(v)));
  }

  bar(t, id, title, used, total, tip) {
    const v = 100 * used / total;
    return v_flex().id(id).gap(4).tooltip(tip ?? title).child(h_flex().gap(8).text_size(11.5).child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(title)).child(div().flex_none().child(`${gb(used)} / ${gb(total)} · ${Math.round(v)}%`)))
      .child(div().w_full().h(6).rounded(3).bg(tint(t.foreground, "18")).child(div().h(6).rounded(3).w(`${Math.max(1, Math.min(100, v)).toFixed(1)}%`).bg(v >= 90 ? t.blocked : hues()[0])));
  }

  card(t, title, side = null) { return v_flex().flex_none().p(10).gap(8).rounded(10).bg(t.surface).border_1().border_color(t.border).child(h_flex().gap(8).items_center().child(div().flex_1().min_w(0).truncate().text_size(12).font_medium().child(title)).when(Boolean(side), (e) => e.child(side))); }

  /** The busiest programs: what each uses now and how that went over two minutes. A click unfolds one. */
  programs(t, name, n) {
    const top = tops.get(name), kinds = [["cores", "CPU"], ["mem", "Memory"], ...(n.gpu.length && name ? [["vram", "GPU"]] : [])], kind = kinds.some(([k]) => k === this.list) ? this.list : "cores";
    const count = n.count || 1, share = (v) => (v == null ? "–" : `${(100 * v / count).toFixed(1)}%`), fmt = kind === "cores" ? share : (v) => (v == null ? "–" : gb(v));
    const rows = top?.rows && largest(top.rows, kind), most = Math.max(1e-9, ...(rows ?? []).map((r) => r[kind] ?? 0)), now = Date.now(), old = top?.at ? now - top.at : 0, live = !top?.error && old < 15_000;
    const spark = this.width < 330 ? 44 : 72, state = !rows ? null : h_flex().gap(5).items_center().flex_none().text_size(10.5).text_color(t.dim).child(div().size(6).rounded(3).bg(live ? t.done ?? t.accent : t.dim)).child(live ? (this.width < 330 ? "" : "Live") : `${Math.round(old / 1000)}s ago`);
    const line = (r) => {
      const on = this.open?.key === r.key, own = Math.max(most * 0.15, ...r.points.filter((p) => now - p.at < 120_000).map((p) => p[kind] ?? 0));
      return h_flex().id(`p-${r.key}`).h(26).mx(-6).px(6).gap(8).items_center().rounded(6).cursor_pointer().bg(on ? t.selected : "#00000000").hover((s) => s.bg(on ? t.selected : t.hover)).text_size(12)
        .on_click((_e, cx) => this.unfold(cx, name, on ? null : r))
        .child(h_flex().flex_1().min_w(0).gap(5).child(div().min_w(0).truncate().child(r.name)).when(r.count > 1, (e) => e.child(div().flex_none().text_color(t.dim).child(`×${r.count}`))))
        .child(div().relative().w(spark).h(16).flex_none().overflow_hidden().child(this.lines(r.points.filter((p) => now - p.at < 120_000), [[(p) => p[kind], hues()[0]]], now - 120_000, now, spark, 16, own * 1.05)))
        .child(div().w(54).flex_none().text_right().font_medium().child(fmt(r[kind])));
    };
    return this.card(t, "Processes", h_flex().gap(8).items_center().when(Boolean(state), (e) => e.child(state)).child(this.seg(t, "top", kinds, kind, (v) => { this.list = v; })))
      .child(v_flex().gap(1).children(!rows ? [h_flex().gap(8).text_size(12).text_color(t.dim).child(top?.error ?? spinner(t.accent))]
        : !rows.length ? [div().text_size(12).text_color(t.dim).child(kind === "vram" ? "No process seen using the GPU" : "None")]
          : rows.flatMap((r) => (this.open?.key === r.key ? [line(r), this.about(t, r, share, count)] : [line(r)]))));
  }

  unfold(cx, name, r) {
    const open = this.open = r && { key: r.key, pid: r.pid, command: undefined };
    cx.notify();
    if (r?.pid) cx.spawn(async (cx) => { try { open.command = await command(name, r.pid); } catch { open.command = null; } cx.notify(); });
  }

  about(t, r, share, count) {
    const fact = (k, v) => h_flex().gap(8).text_size(11.5).child(div().w(64).flex_none().text_color(t.dim).child(k)).child(div().flex_1().min_w(0).truncate().child(v));
    const pids = r.pids ?? (r.pid ? [r.pid] : []), more = (r.count ?? 1) - pids.length;
    return v_flex().id("p-about").gap(4).pt(4).pb(8)
      .child(fact("CPU", `${share(r.cores)} · ${r.cores.toFixed(2)} of ${count} cores`)).when(r.mem != null, (e) => e.child(fact("Memory", gb(r.mem)))).when(r.vram != null, (e) => e.child(fact("VRAM", gb(r.vram))))
      .when(r.age != null, (e) => e.child(fact("Running", since(r.age)))).when(Boolean(r.user), (e) => e.child(fact("User", r.user)))
      .when(pids.length > 0, (e) => e.child(fact("PID", pids.join(", ") + (more > 0 ? ` +${more}` : ""))))
      .when(Boolean(this.open.command), (e) => e.child(div().pt(2).font_family(mono()).text_size(10.5).text_color(t.muted).whitespace_normal().child(this.open.command.length > 220 ? `${this.open.command.slice(0, 220)}…` : this.open.command)));
  }

  detail(t, name) {
    const b = book.get(name), n = b?.now;
    if (!n) return [h_flex().p(16).gap(8).justify_center().text_color(t.dim).child(b?.error ? `Can't connect: ${b.error}` : spinner(t.accent))];
    const facts = [n.count && `${n.count} cores`, n.load && `load ${n.load.map((x) => x.toFixed(1)).join(" · ")}`, n.up && `up ${since(n.up)}`].filter(Boolean).join("  ·  ");
    const out = [this.graph(t, "cpu", "CPU", b.points, [["CPU", (p) => p.cpu]], { note: facts, tip: n.model })];
    out.push(this.programs(t, name, n));
    if (n.cores.length > 1) {
      const room = Math.max(120, this.width - 44) + 2, rows = Math.ceil(n.cores.length * 13 / room), across = Math.ceil(n.cores.length / rows), wide = Math.min(40, Math.floor(room / across) - 2); // whole rows, none left with a single core
      out.push(this.card(t, "Use by core", div().flex_none().text_size(11).text_color(t.dim).child(`highest ${Math.max(...n.cores)}%`)).child(h_flex().w(across * (wide + 2)).flex_wrap().gap(2).children(n.cores.map((v, i) => div().id(`c-${i}`).w(wide).h(15).rounded(3).bg(tint(hues()[0], Math.round(22 + 2.33 * v).toString(16).padStart(2, "0"))).tooltip(`Core ${i}: ${v}%`)))));
    }
    if (n.mem) out.push(this.graph(t, "mem", "Memory", b.points, [["Memory", (p) => p.mem]], { note: `${gb(n.mem.used)} / ${gb(n.mem.total)}${n.swap ? `  ·  swap ${gb(n.swap.used)} / ${gb(n.swap.total)}` : ""}` }));
    n.gpu.forEach((g, i) => out.push(this.graph(t, `gpu-${i}`, n.gpu.length > 1 ? `GPU ${i}` : "GPU", b.points, [["Use", (p) => p.each?.[i]?.[0]], ["VRAM", (p) => p.each?.[i]?.[1]]], { tip: g.name,
      note: [g.name.replace(/^NVIDIA (GeForce )?/, ""), `${gb(g.used)} / ${gb(g.total)}`, g.temp && `${g.temp}°C`, g.watt && `${Math.round(g.watt)} W`].filter(Boolean).join(" · ") })));
    if (b.points.some((p) => p.down != null)) out.push(this.graph(t, "net", "Network", b.points, [["Down", (p) => p.down], ["Up", (p) => p.up]], { max: null, fmt: speed }));
    if (b.points.some((p) => p.read != null)) out.push(this.graph(t, "io", "Disk", b.points, [["Read", (p) => p.read], ["Write", (p) => p.write]], { max: null, fmt: speed }));
    if (n.disks.length) out.push(this.card(t, "Disk space").children(n.disks.map((d, i) => this.bar(t, `d-${i}`, d.at, d.total - d.free, d.total, `${d.at} · ${gb(d.free)} free`))));
    return out;
  }

  render() {
    const t = sideTheme(), all = names(), name = this.name(), from = Date.now() - this.span * 60_000, k = this.kind;
    const top = isRate(k) ? clean(Math.max(1000, ...all.flatMap((n) => (book.get(n)?.points ?? []).filter((p) => p.at >= from).map((p) => p[k] ?? 0)))) : 100;
    return v_flex().id("tern-resources").size_full().text_size(12.5).text_color(t.foreground)
      .on_size_change((s, cx) => { this.width = s.width / (settings()?.zoom ?? 1); cx.notify(); })
      .child(h_flex().h(36).flex_none().pl(14).pr(10).gap(8).items_center().child(div().flex_none().font_semibold().child("Resource")).child(div().flex_1().min_w(0).truncate().text_size(12).text_color(book.get(name)?.error && book.get(name)?.now ? t.blocked : t.muted).child(book.get(name)?.error && book.get(name)?.now ? `${label(name)} · connection lost` : label(name))).child(this.seg(t, "span", SPANS, this.span, (v) => { this.span = v; })))
      .child(v_flex().id("res-body").flex_1().min_h(0).overflow_y_scrollbar().px(10).pb(12).gap(8)
        // Side by side only when there is more than one: a single computer has it all in its cards.
        .when(all.length > 1, (e) => e.child(h_flex().flex_none().child(this.seg(t, "kind", KINDS, k, (v) => { this.kind = v; })))
          .child(v_flex().flex_none().gap(1).pb(4).children(all.map((n) => this.row(t, n, top)))))
        .children(this.detail(t, name)));
  }
}
