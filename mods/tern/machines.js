// What each computer with a space has left: CPU, memory and GPU, a row each, above the Spaces list.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, exec, spaces, settings, shared, setShared, window as win, checking } from "herdr";
import { api } from "./api.js";
import { glyph, tint } from "./ui.js";
import { gb } from "./widgets.js";

const BLOCK = "tern-machines", FOLDED = 30, ROW = 24, MOST = 10;
const NEAR = 4000, FAR = 15_000, SLOW = 60_000; // between looks: here, elsewhere, and where it failed
const FOLD = "tern.machines.folded";

// One look over the machine's connection. A container's own memory limit counts where it has one.
const SH = `s(){ awk '/^cpu /{i=$5+$6;t=0;for(n=2;n<=9;n++)t+=$n;printf "%.0f %.0f\\n",i,t}' /proc/stat; }
if [ -r /proc/stat ]; then
a=$(s); sleep 0.5; b=$(s); echo "cpu $a $b"
awk '/^MemTotal/{t=$2}/^MemAvailable/{a=$2}END{print "mem",t,a}' /proc/meminfo
for f in "/sys/fs/cgroup/memory.max /sys/fs/cgroup/memory.current" "/sys/fs/cgroup/memory/memory.limit_in_bytes /sys/fs/cgroup/memory/memory.usage_in_bytes"; do set -- $f; [ -r $1 ] && [ -r $2 ] && echo "cg $(cat $1) $(cat $2)" && break; done
else n=$(sysctl -n hw.ncpu); ps -A -o %cpu= | awk -v n=$n '{s+=$1}END{print "pct",s/n}'; vm_stat | awk -v t=$(sysctl -n hw.memsize) '/page size of/{p=$8}/Pages free|Pages inactive|Pages speculative/{gsub("\\\\.","",$NF);f+=$NF}END{print "mem",t/1024,f*p/1024}'; fi
df -Pk "$HOME" 2>/dev/null | awk 'NR==2{print "disk",$2,$4}'
command -v nvidia-smi >/dev/null 2>&1 && nvidia-smi --query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu,name --format=csv,noheader,nounits 2>/dev/null | sed 's/^/gpu /'
exit 0`;
const PS = `$o=Get-CimInstance Win32_OperatingSystem;$c=(Get-CimInstance Win32_Processor|Measure-Object LoadPercentage -Average).Average;"pct $c";"mem $($o.TotalVisibleMemorySize) $($o.FreePhysicalMemory)";$d=Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$env:SystemDrive'";"disk $([math]::Floor($d.Size/1024)) $([math]::Floor($d.FreeSpace/1024))";if(Get-Command nvidia-smi -ErrorAction SilentlyContinue){nvidia-smi --query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu,name --format=csv,noheader,nounits|%{"gpu $_"}}`;

export function parseProbe(text) {
  const out = { cpu: null, mem: null, disk: null, gpu: [] };
  for (const line of text.split(/\r?\n/)) {
    const [kind, ...v] = line.trim().split(" "), n = v.map(Number);
    if (kind === "cpu" && n.length === 4 && n[3] > n[1]) out.cpu = 100 * (1 - (n[2] - n[0]) / (n[3] - n[1]));
    else if (kind === "pct") out.cpu = n[0];
    else if (kind === "mem" && n[0] > 0) out.mem = { total: n[0] * 1024, used: (n[0] - n[1]) * 1024 };
    else if (kind === "cg" && n[0] > 0 && out.mem && n[0] < out.mem.total) out.mem = { total: n[0], used: Math.min(n[0], n[1]) };
    else if (kind === "disk" && n[0] > 0) out.disk = { total: n[0] * 1024, free: n[1] * 1024 };
    else if (kind === "gpu") { const [use, used, total, temp, ...name] = line.trim().slice(4).split(",").map((s) => s.trim()); if (Number(total) > 0) out.gpu.push({ use: Number(use) || 0, used: Number(used) * 1048576, total: Number(total) * 1048576, temp: Number(temp) || null, name: name.join(",") }); }
  }
  if (out.cpu != null) out.cpu = Math.max(0, Math.min(100, Math.round(out.cpu)));
  return out;
}

const windows = new Set(); // machines that answer to PowerShell, not sh
async function probe(machine) {
  if (machine == null) { const s = await api("stats"); return { cpu: s.cpu, mem: s.mem, disk: s.disk, gpu: s.gpu ?? [] }; }
  let problem = "응답이 없습니다";
  for (const ps of windows.has(machine) ? [true] : [false, true]) {
    try {
      const r = await exec(ps ? "powershell.exe" : "sh", ps ? ["-NoProfile", "-NonInteractive", "-Command", PS] : ["-c", SH], { on: machine, timeout: 12_000 });
      const got = parseProbe(r.stdout);
      if (got.mem) { if (ps) windows.add(machine); return got; }
      problem = r.stderr.trim().split("\n")[0] || problem;
    } catch (e) { problem = e.message; }
  }
  throw new Error(problem);
}

export class MachinesView {
  constructor(_p, cx) {
    this.width = 260;
    this.seen = new Map(); // machine ("" here) -> {value, error, at, asking}
    if (checking()) return;
    cx.timer.every(1000, (cx) => this.look(cx));
    this.look(cx);
  }

  names() { return [...new Set(spaces().map((s) => s.machine ?? ""))]; }

  look(cx) {
    const names = this.names(), px = shared(FOLD) === true ? FOLDED : FOLDED + Math.min(MOST, names.length) * ROW + 4;
    if (names.length && this.px !== px) { this.px = px; run("layout.resize", { id: BLOCK, px }); }
    if (!win()?.visible || shared(FOLD) === true || this.width < 130) return;
    for (const name of names) {
      const s = this.seen.get(name) ?? { at: 0 };
      this.seen.set(name, s);
      if (s.asking || Date.now() - s.at < (s.error ? SLOW : name ? FAR : NEAR)) continue;
      s.asking = true;
      cx.spawn(async (cx) => {
        try { s.value = await probe(name || null); s.error = null; } catch (e) { s.error = e.message; }
        s.asking = false;
        s.at = Date.now();
        cx.notify();
      });
    }
  }

  // A number over a thin bar: how full it is.
  meter(t, id, label, share, tip) {
    const color = share >= 90 ? t.blocked : share >= 70 ? t.working : t.accent;
    return v_flex().id(id).w(this.width >= 240 ? 44 : 36).flex_none().gap(2).tooltip(tip)
      .child(h_flex().w_full().justify_between().text_size(9.5).line_height("11px").child(div().text_color(t.dim).child(label)).child(div().text_color(share >= 90 ? t.blocked : t.muted).child(String(Math.round(share)))))
      .child(div().w_full().h(3).rounded(2).bg(tint(t.foreground, "18")).child(div().h(3).rounded(2).w(`${Math.max(2, Math.min(100, share)).toFixed(0)}%`).bg(color)));
  }

  row(t, name) {
    const s = this.seen.get(name), v = s?.value, list = spaces(), here = (list.find((x) => x.active)?.machine ?? "") === name;
    const gpu = v?.gpu.length ? v.gpu.reduce((n, g) => n + g.use, 0) / v.gpu.length : null, label = name || "This computer";
    const tip = !v ? s?.error ?? "확인하는 중…" : [label, v.cpu != null && `CPU ${v.cpu}%`, v.mem && `메모리 ${gb(v.mem.used)} / ${gb(v.mem.total)}`, ...v.gpu.map((g, i) => `GPU ${i} ${g.use}% · ${gb(g.used)} / ${gb(g.total)}${g.temp ? ` · ${g.temp}°C` : ""} · ${g.name}`), v.disk && `디스크 여유 ${gb(v.disk.free)} / ${gb(v.disk.total)}`, s.error && `지금은 연결되지 않습니다: ${s.error}`].filter(Boolean).join("\n");
    return h_flex().id(`machine-${name}`).h(ROW).flex_none().px(8).gap(7).items_center().rounded(7).cursor_pointer().bg(here ? t.selected : "#00000000").hover((x) => x.bg(t.hover)).opacity(s?.error && v ? 0.5 : 1)
      .on_click(() => { const first = list.find((x) => (x.machine ?? "") === name); if (first && !here) run("space.select", { id: first.id }); })
      .child(div().id(`machine-name-${name}`).flex_1().min_w(0).truncate().text_size(12).text_color(here ? t.foreground : t.muted).tooltip(tip).child(label))
      .when(Boolean(!v && s?.error), (e) => e.child(div().flex_none().text_size(11).text_color(t.dim).child("연결 안 됨")))
      .when(!v && !s?.error, (e) => e.child(div().flex_none().text_size(11).text_color(t.dim).child("…")))
      .when(v?.cpu != null, (e) => e.child(this.meter(t, `cpu-${name}`, "CPU", v.cpu, tip)))
      .when(Boolean(v?.mem), (e) => e.child(this.meter(t, `mem-${name}`, "MEM", 100 * v.mem.used / v.mem.total, tip)))
      .when(Boolean(v), (e) => e.child(gpu == null ? div().w(this.width >= 240 ? 44 : 36).flex_none() : this.meter(t, `gpu-${name}`, v.gpu.length > 1 ? `GPU×${v.gpu.length}` : "GPU", gpu, tip)));
  }

  render() {
    const t = theme(), names = this.names(), folded = shared(FOLD) === true;
    const root = v_flex().id("tern-machines").size_full().px(8).text_color(t.foreground).overflow_hidden()
      .on_size_change((s, cx) => { this.width = s.width / (settings()?.zoom ?? 1); cx.notify(); });
    if (this.width < 130) return root.px(0).items_center().pt(6).child(glyph("server", 15, t.dim));
    return root
      .child(h_flex().id("machines-head").h(FOLDED - 2).flex_none().pl(8).gap(6).items_center().cursor_pointer().text_size(11.5).font_medium().text_color(t.dim)
        .on_click((_e, cx) => { setShared(FOLD, !folded); this.look(cx); cx.notify(); }).child(glyph(folded ? "right" : "down", 9, t.dim)).child("Resources").child(div().opacity(0.8).child(String(names.length))))
      .when(!folded, (e) => e.child(v_flex().id("machines-list").flex_1().min_h(0).overflow_y_scrollbar().children(names.map((n) => this.row(t, n)))));
  }
}
