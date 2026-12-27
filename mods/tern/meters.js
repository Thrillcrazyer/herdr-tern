// Each computer's meters: read over its Herdr connection, kept for an hour, shared by every copy of the mod.
import { exec, spaces } from "herdr";
import { api } from "./api.js";

const KEEP = 3_600_000;

// One look: raw counters, so a rate is the difference between two looks and the look itself doesn't wait.
// A container's own memory limit counts where it has one.
const SH = String.raw`if [ -r /proc/stat ]; then
awk '/^cpu/{i=$5+$6;t=0;for(n=2;n<=9;n++)t+=$n;printf "%s %.0f %.0f\n",($1=="cpu"?"cpu":"core"),i,t}' /proc/stat
awk '/^MemTotal/{t=$2}/^MemAvailable/{a=$2}/^SwapTotal/{s=$2}/^SwapFree/{f=$2}END{printf "mem %.0f %.0f\nswap %.0f %.0f\n",t,a,s,f}' /proc/meminfo
for f in "/sys/fs/cgroup/memory.max /sys/fs/cgroup/memory.current" "/sys/fs/cgroup/memory/memory.limit_in_bytes /sys/fs/cgroup/memory/memory.usage_in_bytes"; do set -- $f; [ -r $1 ] && [ -r $2 ] && echo "cg $(cat $1) $(cat $2)" && break; done
awk '{print "load",$1,$2,$3}' /proc/loadavg; awk '{print "up",$1}' /proc/uptime
awk -F: 'NR>2{gsub(/ /,"",$1);if($1~/^(en|eth|wl|ww|ib)/){split($2,b," ");r+=b[1];s+=b[9]}}END{printf "net %.0f %.0f\n",r,s}' /proc/net/dev
awk '$3~/^(sd[a-z]+|vd[a-z]+|xvd[a-z]+|nvme[0-9]+n[0-9]+|mmcblk[0-9]+)$/{r+=$6;w+=$10}END{printf "io %.0f %.0f\n",r*512,w*512}' /proc/diskstats 2>/dev/null
else n=$(sysctl -n hw.ncpu); ps -A -o %cpu= | awk -v n=$n '{s+=$1}END{print "pct",s/n,n}'; vm_stat | awk -v t=$(sysctl -n hw.memsize) '/page size of/{p=$8}/Pages free|Pages inactive|Pages speculative/{gsub("\\.","",$NF);f+=$NF}END{print "mem",t/1024,f*p/1024}'; fi
{ df -Pk "$HOME"; df -Pkl; } 2>/dev/null | awk '$1!~/^(tmpfs|devtmpfs|udev|overlay|shm|none|efivarfs|rootfs|\/dev\/loop.*)$/&&$6!~/^\/(etc|usr\/lib)\//&&$2>10000000&&!d[$1]++&&n++<4{print "disk",$2,$4,$6}'
command -v nvidia-smi >/dev/null 2>&1 && nvidia-smi --query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw,power.limit,name --format=csv,noheader,nounits 2>/dev/null | sed 's/^/gpu /'
exit 0`;
const PS = String.raw`$o=Get-CimInstance Win32_OperatingSystem;$c=(Get-CimInstance Win32_Processor|Measure-Object LoadPercentage -Average).Average;"pct $c $env:NUMBER_OF_PROCESSORS";"mem $($o.TotalVisibleMemorySize) $($o.FreePhysicalMemory)";"up $([int]((Get-Date)-$o.LastBootUpTime).TotalSeconds)";$p=@(Get-CimInstance Win32_LogicalDiskToPartition|%{$_.Dependent.DeviceID});Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3'|?{!$p -or $p -contains $_.DeviceID}|select -First 4|%{"disk $([math]::Floor($_.Size/1024)) $([math]::Floor($_.FreeSpace/1024)) $($_.DeviceID)"};$n=Get-NetAdapterStatistics -ErrorAction SilentlyContinue;"net $(($n|measure ReceivedBytes -Sum).Sum) $(($n|measure SentBytes -Sum).Sum)";if(Get-Command nvidia-smi -ErrorAction SilentlyContinue){nvidia-smi --query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw,power.limit,name --format=csv,noheader,nounits|%{"gpu $_"}}`;

// The programs, asked only for the computer that is open: a second of `top`, the largest, and who is on the GPUs.
const TOP = String.raw`LC_ALL=C top -b -d 1 -n 2 -w 200 2>/dev/null | awk '/^ *PID +USER/{n=0;h=1;next} h&&NF>=12&&n<25{l[n++]="cpu "$1" "$2" "$9" "$6" "$12} END{for(i=0;i<n;i++)print l[i]}'
ps -eo pid=,user=,pcpu=,rss=,comm= --sort=-rss 2>/dev/null | head -25 | sed 's/^ */mem /'
command -v nvidia-smi >/dev/null 2>&1 && nvidia-smi --query-compute-apps=pid,used_memory,process_name --format=csv,noheader,nounits 2>/dev/null | sort -t, -k2 -rn | head -8 | while IFS=, read -r p m n; do echo "gpu $p $(ps -o user= -p $p 2>/dev/null || echo -) 0 $m $n"; done
exit 0`;
const PSTOP = "Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Property Name,IDProcess,PercentProcessorTime,WorkingSetPrivate | ? { $_.Name -ne '_Total' -and $_.Name -ne 'Idle' } | % { \"$($_.Name)`t$($_.PercentProcessorTime)`t$($_.WorkingSetPrivate)`t$($_.IDProcess)\" }";

export function parse(text) {
  const out = { cpu: null, cores: [], pct: null, count: null, mem: null, swap: null, load: null, up: null, net: null, io: null, disks: [], gpu: [] };
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const [kind, ...v] = line.trim().split(/\s+/), n = v.map(Number);
    if (kind === "cpu") out.cpu = n; else if (kind === "core") out.cores.push(n);
    else if (kind === "pct") { out.pct = n[0] || 0; out.count = n[1] || null; }
    else if (kind === "mem" && n[0] > 0) out.mem = { total: n[0] * 1024, used: (n[0] - n[1]) * 1024 };
    else if (kind === "swap" && n[0] > 0) out.swap = { total: n[0] * 1024, used: (n[0] - n[1]) * 1024 };
    else if (kind === "cg" && n[0] > 0 && out.mem && n[0] < out.mem.total) out.mem = { total: n[0], used: Math.min(n[0], n[1]) };
    else if (kind === "load") out.load = n; else if (kind === "up") out.up = n[0];
    else if (kind === "net" && Number.isFinite(n[1])) out.net = n; else if (kind === "io" && n[0] + n[1] > 0) out.io = n;
    else if (kind === "disk" && n[0] > 0) out.disks.push({ total: n[0] * 1024, free: n[1] * 1024, at: v.slice(2).join(" ") });
    else if (kind === "gpu") {
      const [use, used, total, temp, watt, limit, ...name] = line.trim().slice(4).split(",").map((s) => s.trim());
      if (Number(total) > 0) out.gpu.push({ use: Number(use) || 0, used: Number(used) * 1048576, total: Number(total) * 1048576, temp: Number(temp) || null, watt: Number(watt) || null, limit: Number(limit) || null, name: name.join(", ") });
    }
  }
  return out;
}

const share = (a, b) => (a && b && b[1] > a[1] ? Math.max(0, Math.min(100, 100 * (1 - (b[0] - a[0]) / (b[1] - a[1])))) : null);
const rate = (a, b, sec) => (a && b && sec > 0 && sec < 200 && b[0] >= a[0] && b[1] >= a[1] ? [(b[0] - a[0]) / sec, (b[1] - a[1]) / sec] : null);

/** What two looks say: the numbers now, and the point for the graphs. */
export function reading(before, raw, at) {
  const sec = before ? (at - before.at) / 1000 : 0, old = before?.raw;
  const now = { cpu: raw.pct ?? share(old?.cpu, raw.cpu), cores: raw.shares ?? (old?.cores.length === raw.cores.length ? raw.cores.map((c, i) => Math.round(share(old.cores[i], c) ?? 0)) : []), count: raw.count ?? (raw.cores.length || null),
    mem: raw.mem, swap: raw.swap, load: raw.load, up: raw.up, disks: raw.disks, gpu: raw.gpu, net: rate(old?.net, raw.net, sec), io: rate(old?.io, raw.io, sec), model: raw.model ?? null };
  const mean = (f) => (raw.gpu.length ? raw.gpu.reduce((n, g) => n + f(g), 0) / raw.gpu.length : null);
  return { now, point: { at, cpu: now.cpu, mem: raw.mem ? 100 * raw.mem.used / raw.mem.total : null, gpu: mean((g) => g.use), vram: mean((g) => 100 * g.used / g.total), each: raw.gpu.map((g) => [g.use, 100 * g.used / g.total]), down: now.net?.[0] ?? null, up: now.net?.[1] ?? null, read: now.io?.[0] ?? null, write: now.io?.[1] ?? null } };
}

const windows = new Set(); // machines that answer to PowerShell, not sh
async function ask(machine, sh, ps, good) {
  let problem = "No answer";
  for (const w of windows.has(machine) ? [true] : [false, true]) {
    try {
      const r = await exec(w ? "powershell.exe" : "sh", w ? ["-NoProfile", "-NonInteractive", "-Command", ps] : ["-c", sh], { on: machine, timeout: 12_000 });
      if (good(r.stdout)) { if (w) windows.add(machine); return { text: r.stdout, windows: w }; }
      problem = r.stderr.trim().split("\n")[0] || problem;
    } catch (e) { problem = e.message; }
  }
  throw new Error(problem);
}

// This computer: the bridge has most of it; `netstat -e` counts bytes, and the watts come from nvidia-smi.
async function here() {
  const quiet = (p) => p.then((r) => (r.code === 0 ? r.stdout : ""), () => "");
  const s = await api("stats"), nt = /^[A-Za-z]:|^\\\\/.test(spaces()[0]?.folder ?? "C:");
  const [net, gpu] = await Promise.all([nt ? quiet(exec("netstat", ["-e"], { timeout: 6000 })) : "", s.gpu?.length ? quiet(exec("nvidia-smi", ["--query-gpu=power.draw,power.limit", "--format=csv,noheader,nounits"], { timeout: 6000 })) : ""]);
  const bytes = /(\d{3,})\s+(\d{3,})/.exec(net), watts = gpu.trim().split("\n").map((l) => l.split(",").map(Number));
  return { ...parse(""), pct: s.cpu, shares: s.cores, count: s.cores.length, model: s.model, mem: s.mem, up: s.uptime, disks: s.disks ?? [], net: bytes ? [Number(bytes[1]), Number(bytes[2])] : null, gpu: (s.gpu ?? []).map((g, i) => ({ ...g, watt: watts[i]?.[0] || null, limit: watts[i]?.[1] || null })) };
}

export const book = new Map(); // machine ("" here) -> {points, now, raw, at, error, asking, top}
export const names = () => [...new Set(["", ...spaces().map((s) => s.machine ?? "")])];
const open = { name: null, at: 0 };
/** The panel says which computer it shows: that one is asked more often. */
export function watching(name) { open.name = name; open.at = Date.now(); }

/** Asks the computers whose turn it is. Anyone may call it, as often as they like. */
export function gather() {
  const t = Date.now(), seen = t - open.at < 3000, all = names();
  for (const k of book.keys()) if (!all.includes(k)) book.delete(k);
  for (const name of all) {
    const b = book.get(name) ?? { points: [], at: 0, asking: 0 };
    book.set(name, b);
    // A copy of the mod that closed never hears its answer: after a while somebody else asks.
    if (t - b.asking < 30_000) continue;
    const gap = b.error ? 45_000 : b.points.length === 1 ? 2000 : !seen ? 30_000 : name === open.name ? (name ? 4000 : 2000) : 12_000;
    if (t - b.at < gap) continue;
    b.asking = t;
    look(name, b, t);
  }
}

async function look(name, b, mine) {
  try {
    const raw = name ? parse((await ask(name, SH, PS, (s) => parse(s).mem)).text) : await here();
    if (b.asking !== mine) return;
    const at = Date.now(), r = reading(b.raw ? { at: b.at, raw: b.raw } : null, raw, at);
    b.raw = raw; b.now = r.now; b.error = null; b.at = at;
    b.points.push(r.point);
    while (b.points.length && at - b.points[0].at > KEEP) b.points.shift();
  } catch (e) { if (b.asking !== mine) return; b.error = e.message; b.at = Date.now(); }
  b.asking = 0;
}

const UNIT = { "": 1024, k: 1024, m: 1024 ** 2, g: 1024 ** 3, t: 1024 ** 4 }; // `top` and `ps` count in KiB
const size = (s) => { const m = /^([\d.]+)([kmgt]?)/i.exec(s ?? ""); return m ? Number(m[1]) * UNIT[m[2].toLowerCase()] : 0; };
export function parseTop(text) {
  const out = { cpu: [], mem: [], gpu: [] };
  for (const line of text.split(/\r?\n/)) {
    const m = /^(cpu|mem|gpu) (\d+) +(\S+) +([\d.]+) +(\S+) +(.+)$/.exec(line.trim());
    if (m) out[m[1]].push({ pid: Number(m[2]), user: m[3], cores: Number(m[4]) / 100, mem: m[1] === "gpu" ? Number(m[5]) * 1048576 : size(m[5]), name: m[6].trim().split(/[\\/]/).pop() });
  }
  return out;
}

/** The programs on a computer: {cpu, mem, gpu}, each the largest first. */
async function programs(name) {
  if (!name) {
    const r = await api("processes"), n = book.get("")?.now?.count ?? 1, to = ({ cpu, pids, ...x }) => ({ ...x, pid: pids[0], pids, cores: cpu * n / 100 });
    return { cpu: r.cpu.map(to), mem: r.mem.map(to), gpu: [] };
  }
  const r = await ask(name, TOP, PSTOP, (s) => s.trim());
  if (!r.windows) return parseTop(r.text);
  const by = new Map();
  for (const l of r.text.split(/\r?\n/)) { const [a, c, m, pid] = l.split("\t"); if (pid == null) continue; const k = a.replace(/#\d+$/, ""), g = by.get(k) ?? { name: k, cores: 0, mem: 0, count: 0, pid: Number(pid) }; g.cores += Number(c) / 100; g.mem += Number(m); g.count++; by.set(k, g); }
  const top = (k) => [...by.values()].sort((a, b) => b[k] - a[k]).slice(0, 25);
  return { cpu: top("cores"), mem: top("mem"), gpu: [] };
}

/** One look at the programs added to those before: each has a `key` and its `points`, the figures over time. */
export function follow(before, { cpu, mem, gpu }, at) {
  const keyOf = (r) => (r.count ? r.name : `${r.pid} ${r.name}`), rows = new Map(), old = new Map((before ?? []).map((r) => [r.key, r]));
  for (const r of cpu) rows.set(keyOf(r), { ...r });
  // One that only the list by memory has: `ps` tells its average since it began, so with a list by CPU it counts as idle.
  for (const r of mem) if (!rows.has(keyOf(r))) rows.set(keyOf(r), { ...r, cores: cpu.length && !r.count ? 0 : r.cores });
  for (const r of gpu) { const k = keyOf(r), was = rows.get(k); rows.set(k, { ...(was ?? { ...r, mem: null }), vram: r.mem }); }
  for (const [key, r] of rows) { r.key = key; r.points = [...(old.get(key)?.points ?? []).filter((p) => at - p.at < LOOKBACK), { at, cores: r.cores, mem: r.mem, vram: r.vram ?? null }]; }
  // Those that fell off the lists are kept a while: they come back with their past.
  for (const [key, r] of old) if (!rows.has(key) && at - (r.gone ?? at) < 60_000) rows.set(key, { ...r, gone: r.gone ?? at, points: [...r.points, { at, cores: 0, mem: null, vram: null }] });
  return [...rows.values()];
}
const LOOKBACK = 900_000;

/** The largest by `k`, going by the last few looks: a list that jumps at each can't be read. */
export function largest(rows, k, count = 8) {
  const of = (r) => { const l = r.points.slice(-3).map((p) => p[k]).filter((v) => v != null); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0; };
  return rows.filter((r) => !r.gone).map((r) => [of(r), r]).filter(([v]) => v > (k === "cores" ? 0.005 : 0)).sort((a, b) => b[0] - a[0]).slice(0, count).map(([, r]) => r);
}

export const tops = new Map(); // machine -> {rows, at, asking, took, error}
/** Looks at the programs of the computer that is shown, when it is time to. */
export function survey(name) {
  const top = tops.get(name) ?? { rows: null, at: 0, asking: 0, took: 0, error: null }, t = Date.now();
  tops.set(name, top);
  if (!book.get(name)?.now || t - top.asking < 30_000 || t - top.at < Math.max(top.error ? 15_000 : 2500, 2 * top.took)) return;
  top.asking = t;
  programs(name).then((r) => { if (top.asking === t) { top.at = Date.now(); top.rows = follow(top.rows, r, top.at); top.error = null; } }, (e) => { if (top.asking === t) { top.at = Date.now(); top.error = e.message; } })
    .then(() => { if (top.asking === t) { top.took = Date.now() - t; top.asking = 0; } });
}

/** The command line of a program, or null. */
export async function command(name, pid) {
  if (!name) return (await api("command", { pid })).command;
  const r = await ask(name, `ps -o args= -p ${Number(pid)} || echo`, `(Get-CimInstance Win32_Process -Filter 'ProcessId=${Number(pid)}').CommandLine`, () => true);
  return r.text.trim().slice(0, 600) || null;
}
