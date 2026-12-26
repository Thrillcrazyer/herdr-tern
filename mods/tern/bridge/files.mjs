// Files for a chat: the names of its folder's (for `@`), pictures that go with a message, and those
// a tool answers with, which the panel shows from Herdr's own folder.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { basename, extname, join } from "node:path";

const MOST = 20_000, LARGEST = 10 * 1024 * 1024, KEEP = 14 * 86_400_000;
const TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp" };
const SKIP = new Set(["node_modules", ".git", "__pycache__", ".venv", "venv", "dist", "build", "target", ".next", ".cache"]);
const exec = (file, args, options = {}) => new Promise((ok, no) => execFile(file, args, { windowsHide: true, timeout: 20_000, maxBuffer: 16 * 1024 * 1024, ...options }, (e, out, err) => (e ? no(new Error(String(err).trim().split("\n").pop() || e.message)) : ok(out))));

// ---- the names

const lists = new Map(); // folder -> {at, names: a promise}

async function walk(root) {
  const out = [], left = [""], until = Date.now() + 3000;
  while (left.length && out.length < MOST && Date.now() < until) {
    const dir = left.shift();
    for (const f of await readdir(join(root, dir), { withFileTypes: true }).catch(() => [])) {
      const path = dir ? `${dir}/${f.name}` : f.name;
      if (f.isDirectory()) { if (!SKIP.has(f.name)) left.push(path); } else if (f.isFile()) out.push(path);
    }
  }
  return out;
}

const THERE = `cd "$1" || exit 1; git ls-files -co --exclude-standard 2>/dev/null | head -n ${MOST} | grep . || find . -maxdepth 5 -name node_modules -prune -o -name .git -prune -o -type f -print 2>/dev/null | head -n ${MOST} | cut -c3-`;

async function names({ cwd, machine }, hc) {
  if (machine) { if (!hc) return []; return (await exec(hc, ["exec", "--on", machine, "sh", "-c", THERE, "sh", cwd])).split("\n").filter(Boolean); }
  const git = await exec("git", ["-C", cwd, "-c", "core.quotepath=off", "ls-files", "-co", "--exclude-standard", "-z"]).catch(() => "");
  return git ? [...new Set(git.split("\0").filter(Boolean))].slice(0, MOST) : walk(cwd);
}

/** The best matches first: the name itself, its start, then anywhere in the path, then its letters in order. */
export function rank(all, words, most = 8) {
  const q = words.toLowerCase(), found = [];
  for (const path of all) {
    const p = path.toLowerCase(), name = p.slice(p.lastIndexOf("/") + 1);
    let score = !q ? 3 : name === q ? 0 : name.startsWith(q) ? 1 : name.includes(q) ? 2 : p.includes(q) ? 3 : null;
    if (score == null) { let i = 0; for (const c of p) if (c === q[i]) i++; if (i < q.length) continue; score = 4; }
    found.push([score, path.length, path]);
  }
  return found.sort((a, b) => a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : 1)).slice(0, most).map((x) => x[2]);
}

export async function find(chat, words, hc) {
  const key = `${chat.machine ?? ""}:${chat.cwd}`;
  let l = lists.get(key);
  if (!l || Date.now() - l.at > 15_000) {
    lists.set(key, l = { at: Date.now(), names: names(chat, hc) });
    l.names.catch(() => lists.delete(key));
    if (lists.size > 20) lists.delete(lists.keys().next().value);
  }
  return rank(await l.names, String(words ?? "").replaceAll("\\", "/"));
}

// ---- pictures

/** A picture file as an attachment, or null when it isn't one. */
export function picture(path, name = basename(path)) {
  const mime = TYPES[extname(path).toLowerCase()];
  if (!mime) return null;
  if (statSync(path).size > LARGEST) throw new Error(`${name} is larger than 10 MB`);
  return { name, uri: path, mime, image: readFileSync(path).toString("base64") };
}

const sweep = (dir) => { for (const f of readdirSync(dir)) try { const p = join(dir, f); if (Date.now() - statSync(p).mtimeMs > KEEP) rmSync(p); } catch {} };

/** The picture on the clipboard, as a file in `dir`; null when there is none. */
export async function pasted(dir) {
  mkdirSync(dir, { recursive: true });
  sweep(dir);
  const file = join(dir, `Pasted ${new Date().toISOString().slice(0, 23).replace(/[:.]/g, "-")}.png`);
  if (process.platform === "win32") {
    // The path goes in by the environment: nothing in it is read as a script.
    await exec("powershell.exe", ["-NoProfile", "-STA", "-Command", "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $i=[System.Windows.Forms.Clipboard]::GetImage(); if($i){$i.Save($env:TERN_PASTE,[System.Drawing.Imaging.ImageFormat]::Png)}"], { env: { ...process.env, TERN_PASTE: file } });
  } else if (process.platform === "darwin") {
    await exec("osascript", ["-e", "on run a", "-e", "set d to the clipboard as «class PNGf»", "-e", "set f to open for access POSIX file (item 1 of a) with write permission", "-e", "write d to f", "-e", "close access f", "-e", "end run", file]).catch(() => {});
  } else {
    const out = await exec("wl-paste", ["-t", "image/png"], { encoding: "buffer" }).catch(() => exec("xclip", ["-selection", "clipboard", "-t", "image/png", "-o"], { encoding: "buffer" })).catch(() => null);
    if (out?.length) writeFileSync(file, out, { mode: 0o600 });
  }
  return existsSync(file) && statSync(file).size ? file : null;
}

const PICTURES = "data/tern/pictures";

/** The size of a picture from its first bytes; a common one where that isn't said. */
export function sizeOf(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.toString("latin1", 0, 3) === "GIF") return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b[0] === 0xff && b[1] === 0xd8) for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) {
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
  }
  if (b.toString("latin1", 8, 16) === "WEBPVP8X") return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  return { w: 800, h: 600 };
}

let home = null, swept = false;
/** Herdr's folder: a panel shows pictures from there only. */
export const showIn = (dir) => { home = dir; };

/** Keeps a picture an agent sent; {path, w, h} as the panel needs it, or null. */
export function keep({ data, mimeType } = {}) {
  const ext = Object.keys(TYPES).find((k) => TYPES[k] === mimeType);
  if (!home || !ext || typeof data !== "string" || data.length > LARGEST * 1.4) return null;
  const dir = join(home, PICTURES), name = createHash("sha256").update(data).digest("hex").slice(0, 24) + ext;
  try {
    mkdirSync(dir, { recursive: true });
    if (!swept) { swept = true; sweep(dir); }
    const bytes = Buffer.from(data, "base64");
    if (!existsSync(join(dir, name))) writeFileSync(join(dir, name), bytes, { mode: 0o600 });
    return { path: `${PICTURES}/${name}`, ...sizeOf(bytes) };
  } catch (e) { console.error("picture", e.message); return null; }
}
