// PDFs for a window that can only draw pictures and text: pdf.js reads the file, @napi-rs/canvas
// paints the pages the panel asks for. Nothing in the file runs: pdf.js's scripting isn't loaded.
import { createRequire } from "node:module";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DATA } from "./acp.mjs";
import { need } from "./setup.mjs";
import { SHOTS, shotsIn } from "./page.mjs";

const MAX = 150 * 1024 * 1024, MAX_TEXT = 200_000, KEEP = 6;
const open = new Map(); // id -> {doc, at}
let lib = null;

async function pdfjs() {
  need("web");
  if (lib) return lib;
  const require = createRequire(join(DATA, "web", "package.json"));
  const root = dirname(require.resolve("pdfjs-dist/package.json"));
  const canvas = require("@napi-rs/canvas");
  for (const name of ["DOMMatrix", "ImageData", "Path2D"]) globalThis[name] ??= canvas[name];
  const api = await import(pathToFileURL(join(root, "legacy", "build", "pdf.mjs")).href);
  return lib = { api, canvas, root };
}

export const isPdf = (url) => /\.pdf([?#]|$)/i.test(url);

async function bytes(url) {
  if (url.startsWith("file:")) {
    const path = fileURLToPath(url), s = await stat(path).catch(() => null);
    if (!s?.isFile()) throw new Error(`No such file: ${path}`);
    if (s.size > MAX) throw new Error("This PDF is too big (over 150 MB)");
    return readFile(path);
  }
  const r = await fetch(url, { signal: AbortSignal.timeout(60_000), headers: { "user-agent": "Mozilla/5.0 (compatible; herdr-tern)" } });
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}: ${url}`);
  if (Number(r.headers.get("content-length")) > MAX) throw new Error("This PDF is too big (over 150 MB)");
  const data = Buffer.from(await r.arrayBuffer());
  if (data.length > MAX) throw new Error("This PDF is too big (over 150 MB)");
  return data;
}

/** A page's words as paragraphs: lines by their baseline, a blank line where the gap is wide. */
function words(content) {
  let out = "", y = null, height = 0;
  for (const item of content.items) {
    if (typeof item.str !== "string") continue;
    const at = item.transform[5], h = item.height || height || 10;
    if (y != null && Math.abs(at - y) > h * 0.5) out = out.trimEnd() + (Math.abs(at - y) > h * 1.9 ? "\n\n" : "\n");
    out += item.str;
    if (item.str.trim()) { y = at; height = h; }
  }
  return out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export async function openPdf(url) {
  const { api, root } = await pdfjs();
  const data = await bytes(url);
  const id = createHash("sha256").update(data).digest("hex").slice(0, 16);
  let held = open.get(id);
  if (!held) {
    const dir = (name) => join(root, name).replaceAll("\\", "/") + "/";
    const doc = await api.getDocument({ data: new Uint8Array(data), cMapUrl: dir("cmaps"), cMapPacked: true, standardFontDataUrl: dir("standard_fonts"), wasmUrl: dir("wasm"), iccUrl: dir("iccs"), isEvalSupported: false, verbosity: 0 }).promise
      .catch((e) => { throw new Error(e.name === "PasswordException" ? "This PDF has a password" : `Couldn't read the PDF: ${e.message}`); });
    held = { doc, at: 0 };
    open.set(id, held);
    for (const [k, v] of [...open].sort((a, b) => a[1].at - b[1].at).slice(0, Math.max(0, open.size - KEEP))) if (k !== id) { open.delete(k); v.doc.loadingTask.destroy(); }
  }
  held.at = Date.now();
  const pages = [], text = [];
  let length = 0;
  for (let n = 1; n <= held.doc.numPages; n++) {
    const page = await held.doc.getPage(n), v = page.getViewport({ scale: 1 });
    pages.push({ w: v.width, h: v.height });
    if (length < MAX_TEXT) { const s = words(await page.getTextContent()); length += s.length; text.push(s); }
  }
  const info = await held.doc.getMetadata().catch(() => null);
  const name = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "PDF");
  return { kind: "pdf", id, url, title: info?.info?.Title?.trim() || name, name, pages, text, cut: length >= MAX_TEXT, empty: !text.some((s) => s) };
}

/** Paints pages (1-based) `width` px wide; what's already painted is reused. */
export async function paint({ id, pages, width, home }) {
  const { canvas } = await pdfjs();
  const held = open.get(id);
  if (!held) throw Object.assign(new Error("This PDF was put away"), { status: 404 });
  held.at = Date.now();
  width = Math.round(Math.max(200, Math.min(2400, width)));
  const dir = shotsIn(home);
  await mkdir(dir, { recursive: true });
  const out = [];
  for (const n of (pages ?? []).slice(0, 6)) {
    if (!Number.isInteger(n) || n < 1 || n > held.doc.numPages) continue;
    const file = `pdf-${id}-${n}-${width}.png`, path = join(dir, file);
    if (!await stat(path).catch(() => null)) {
      const page = await held.doc.getPage(n), viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
      const surface = canvas.createCanvas(Math.ceil(viewport.width), Math.min(8000, Math.ceil(viewport.height)));
      await page.render({ canvas: surface, canvasContext: surface.getContext("2d"), viewport, background: "#ffffff" }).promise;
      await writeFile(path, await surface.encode("png"));
      page.cleanup();
    }
    out.push({ n, path: `${SHOTS}/${file}` });
  }
  return { width, pages: out };
}
