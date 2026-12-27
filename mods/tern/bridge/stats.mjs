// The machine's meters for the widgets: sampled when somebody asks, never on its own.
import os from "node:os";
import { execFile } from "node:child_process";
import { readFile, readdir, statfs } from "node:fs/promises";

const win = process.platform === "win32";
const run = (cmd, args, timeout = 8000) => new Promise((ok) => execFile(cmd, args, { windowsHide: true, timeout, maxBuffer: 4 << 20 }, (e, out) => ok(e ? null : String(out))));
const KEEP = 90;

let last = null, at = 0, value = null, gpuAt = 0, gpu = null, hasGpu = true, disks = [], diskAt = 0, letters = [], lettersAt = 0;
const history = { cpu: [], mem: [], gpu: [] };
const push = (list, v) => { list.push(Math.round(v)); if (list.length > KEEP) list.shift(); };
const busy = (a, b) => { const total = b.total - a.total; return total > 0 ? Math.max(0, Math.min(100, 100 * (1 - (b.idle - a.idle) / total))) : 0; };
const read = () => os.cpus().map(({ times: t }) => ({ idle: t.idle, total: t.user + t.nice + t.sys + t.idle + t.irq }));

async function readGpu() {
  const out = await run("nvidia-smi", ["--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu", "--format=csv,noheader,nounits"]);
  if (!out) { hasGpu = false; gpu = null; return; }
  gpu = out.trim().split("\n").map((l) => { const [name, use, used, total, temp] = l.split(",").map((s) => s.trim()); return { name, use: Number(use) || 0, used: Number(used) * 1048576 || 0, total: Number(total) * 1048576 || 0, temp: Number(temp) || null }; });
}

async function freeMemory() {
  if (process.platform !== "darwin") return os.freemem();
  const out = await run("vm_stat", []); // macOS counts its file cache as used
  const size = Number(/page size of (\d+)/.exec(out ?? "")?.[1]), n = (k) => Number(new RegExp(`${k}:\\s+(\\d+)`).exec(out)?.[1] ?? 0);
  return size ? (n("Pages free") + n("Pages inactive") + n("Pages speculative")) * size : os.freemem();
}

const HOME = win ? os.homedir().slice(0, 2).toUpperCase() : "~";
// Only what lies on a real disk: Windows calls Google Drive's letters fixed disks too, with the sizes of another one.
const LETTERS = "Get-CimInstance Win32_LogicalDiskToPartition | % { $_.Dependent.DeviceID }";
async function readLetters() {
  const out = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", LETTERS], 15_000);
  if (out) { letters = out.split(/\r?\n/).map((l) => l.trim().toUpperCase()).filter((l) => /^[A-Z]:$/.test(l)); diskAt = 0; }
}
/** [{at, free, total}], the home folder's first. */
async function readDisks() {
  const all = [HOME, ...[...new Set(letters)].filter((l) => l !== HOME).sort()];
  return (await Promise.all(all.map(async (at) => {
    const s = await statfs(at === "~" ? os.homedir() : `${at}\\`).catch(() => null);
    return s?.blocks ? { at, free: s.bavail * s.bsize, total: s.blocks * s.bsize } : null;
  }))).filter(Boolean);
}

export async function stats() {
  if (value && Date.now() - at < 900) return value;
  if (!last) { last = read(); await new Promise((r) => setTimeout(r, 250)); }
  const now = read(), cores = now.map((c, i) => Math.round(busy(last[i] ?? c, c)));
  last = now;
  at = Date.now();
  if (hasGpu && at - gpuAt > 2500) { gpuAt = at; if (gpu) readGpu(); else await readGpu(); }
  if (win && at - lettersAt > 300_000) { lettersAt = at; readLetters(); } // not waited for: the other disks come with a later look
  if (at - diskAt > 60_000) { diskAt = at; disks = await readDisks(); }
  const cpu = cores.reduce((a, b) => a + b, 0) / (cores.length || 1), total = os.totalmem(), used = total - await freeMemory();
  push(history.cpu, cpu); push(history.mem, 100 * used / total); if (gpu?.length) push(history.gpu, gpu[0].use);
  return value = { cpu: Math.round(cpu), cores, model: os.cpus()[0]?.model.trim() ?? "", mem: { used, total }, gpu, disks, uptime: os.uptime(), history };
}

// ---- programs: counters of CPU time, so that a figure is what was used since the look before, not since the program began

const PS = "Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property Name,IDProcess,PercentProcessorTime,WorkingSetPrivate,ElapsedTime,Timestamp_Object,Frequency_Object | ? { $_.IDProcess -ne 0 } | % { \"$($_.IDProcess)`t$($_.PercentProcessorTime / 1e7)`t$($_.WorkingSetPrivate)`t$(($_.Timestamp_Object - $_.ElapsedTime) / $_.Frequency_Object)`t$($_.Name)\" }";
const clock = (s) => { const [rest, days] = s.split("-").reverse(); return rest.split(":").reduce((a, x) => a * 60 + Number(x), 0) + Number(days ?? 0) * 86_400; }; // [dd-]hh:mm:ss

/** [{pid, name, time: CPU seconds so far, mem, age: seconds}] */
async function programs() {
  if (win) {
    const out = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", PS], 15_000);
    return (out ?? "").trim().split(/\r?\n/).map((l) => l.split("\t")).filter((r) => r.length === 5).map(([pid, time, mem, age, name]) => ({ pid: Number(pid), time: Number(time), mem: Number(mem), age: Number(age), name: name.replace(/#\d+$/, "") }));
  }
  if (process.platform === "linux") {
    const up = os.uptime(), all = (await readdir("/proc")).filter((d) => /^\d+$/.test(d));
    return (await Promise.all(all.map(async (pid) => {
      const s = await readFile(`/proc/${pid}/stat`, "utf8").catch(() => null), end = s?.lastIndexOf(")");
      if (!s) return null;
      const v = s.slice(end + 2).split(" ").map(Number); // from the third field on; 100 ticks a second, 4 KiB a page
      return { pid: Number(pid), name: s.slice(s.indexOf("(") + 1, end), time: (v[11] + v[12]) / 100, age: Math.max(0, up - v[19] / 100), mem: v[21] * 4096 };
    }))).filter(Boolean);
  }
  const out = await run("ps", ["-Ao", "pid=,time=,rss=,etime=,comm="]);
  return (out ?? "").trim().split("\n").map((l) => /^\s*(\d+)\s+(\S+)\s+(\d+)\s+(\S+)\s+(.+)$/.exec(l)).filter(Boolean)
    .map((m) => ({ pid: Number(m[1]), time: clock(m[2]), mem: Number(m[3]) * 1024, age: clock(m[4]), name: m[5].split("/").pop() }));
}

/** Two looks `sec` apart as programs of one name together: `cpu` in percent of the whole computer, the busiest one's `pid` first. */
export function usage(before, now, sec, cores) {
  const old = new Map(before.map((p) => [p.pid, p])), by = new Map();
  for (const p of now) {
    const was = old.get(p.pid), same = was && was.name === p.name && was.time <= p.time;
    const cpu = sec > 0 ? Math.min(100, 100 * (same ? p.time - was.time : p.age <= sec ? p.time : 0) / sec / cores) : 0;
    const g = by.get(p.name) ?? { name: p.name, cpu: 0, mem: 0, count: 0, age: 0, pids: [] };
    g.cpu += cpu; g.mem += p.mem; g.count++; g.age = Math.max(g.age, p.age); g.pids.push([cpu, p.mem, p.pid]);
    by.set(p.name, g);
  }
  return [...by.values()].map((g) => ({ ...g, cpu: Math.round(Math.min(100, g.cpu) * 10) / 10, age: Math.round(g.age), pids: g.pids.sort((a, b) => b[0] - a[0] || b[1] - a[1]).slice(0, 5).map((x) => x[2]) }));
}

const MOST = 30;
let seen = null, looking = null; // {at, list} of the look before; one look at a time, whoever asks
const look = async () => { const at = performance.now(), list = await programs(); return { at: (at + performance.now()) / 2, list }; };
/** The programs using the most CPU and the most memory. */
export function processes() {
  return looking ??= (async () => {
    try {
      if (!seen?.list.length || performance.now() - seen.at > 30_000) { seen = await look(); await new Promise((r) => setTimeout(r, 700)); }
      const now = await look();
      if (!now.list.length) throw new Error("The programs can't be read");
      const all = usage(seen.list, now.list, (now.at - seen.at) / 1000, os.cpus().length || 1), top = (k) => [...all].sort((a, b) => b[k] - a[k]).slice(0, MOST);
      seen = now;
      return { cpu: top("cpu"), mem: top("mem") };
    } finally { looking = null; }
  })();
}

/** The command line a program was started with. */
export async function command({ pid }) {
  if (!Number.isInteger(pid) || pid <= 0) throw new Error("No such process");
  const out = win ? await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `[Console]::OutputEncoding=[Text.Encoding]::UTF8;(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`]) : await run("ps", ["-o", "args=", "-p", String(pid)]);
  return { command: out?.trim().slice(0, 600) || null };
}
