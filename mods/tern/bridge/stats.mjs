// The machine's meters for the widgets: sampled when somebody asks, never on its own.
import os from "node:os";
import { execFile } from "node:child_process";
import { statfs } from "node:fs/promises";

const win = process.platform === "win32";
const run = (cmd, args, timeout = 8000) => new Promise((ok) => execFile(cmd, args, { windowsHide: true, timeout, maxBuffer: 4 << 20 }, (e, out) => ok(e ? null : String(out))));
const KEEP = 90;

let last = null, at = 0, value = null, gpuAt = 0, gpu = null, hasGpu = true, disk = null, diskAt = 0;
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

export async function stats() {
  if (value && Date.now() - at < 900) return value;
  if (!last) { last = read(); await new Promise((r) => setTimeout(r, 250)); }
  const now = read(), cores = now.map((c, i) => Math.round(busy(last[i] ?? c, c)));
  last = now;
  at = Date.now();
  if (hasGpu && at - gpuAt > 2500) { gpuAt = at; if (gpu) readGpu(); else await readGpu(); }
  if (at - diskAt > 60_000) { diskAt = at; const s = await statfs(os.homedir()).catch(() => null); disk = s ? { free: s.bavail * s.bsize, total: s.blocks * s.bsize } : null; }
  const cpu = cores.reduce((a, b) => a + b, 0) / (cores.length || 1), total = os.totalmem(), used = total - await freeMemory();
  push(history.cpu, cpu); push(history.mem, 100 * used / total); if (gpu?.length) push(history.gpu, gpu[0].use);
  return value = { cpu: Math.round(cpu), cores, model: os.cpus()[0]?.model.trim() ?? "", mem: { used, total }, gpu, disk, uptime: os.uptime(), history };
}

/** The programs using the most CPU, helpers of one name together. */
export async function processes() {
  let rows = [];
  if (win) {
    const out = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Property Name,PercentProcessorTime,WorkingSetPrivate | ? { $_.Name -ne '_Total' -and $_.Name -ne 'Idle' } | % { \"$($_.Name)`t$($_.PercentProcessorTime)`t$($_.WorkingSetPrivate)\" }"], 15_000);
    const n = os.cpus().length || 1;
    rows = (out ?? "").trim().split(/\r?\n/).map((l) => l.split("\t")).filter((r) => r.length === 3).map(([name, cpu, mem]) => ({ name: name.replace(/#\d+$/, ""), cpu: Number(cpu) / n, mem: Number(mem) }));
  } else {
    const out = await run("ps", ["-Ao", "pcpu=,rss=,comm="]), n = os.cpus().length || 1;
    rows = (out ?? "").trim().split("\n").map((l) => /^\s*([\d.]+)\s+(\d+)\s+(.+)$/.exec(l)).filter(Boolean).map((m) => ({ name: m[3].split("/").pop(), cpu: Number(m[1]) / n, mem: Number(m[2]) * 1024 }));
  }
  const by = new Map();
  for (const r of rows) { const g = by.get(r.name) ?? { name: r.name, cpu: 0, mem: 0, count: 0 }; g.cpu += r.cpu; g.mem += r.mem; g.count++; by.set(r.name, g); }
  const all = [...by.values()];
  const top = (k) => [...all].sort((a, b) => b[k] - a[k]).slice(0, 8);
  return { cpu: top("cpu").map((r) => ({ ...r, cpu: Math.round(r.cpu * 10) / 10 })), mem: top("mem").map((r) => ({ ...r, cpu: Math.round(r.cpu * 10) / 10 })) };
}
