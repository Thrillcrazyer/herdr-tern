// Reads an HTML page (a URL or a local file) for a window without a web view: a headless Edge or
// Chrome renders it once in a throwaway profile, and gives back
//   - reader: the article as Markdown, drawn natively by the panel;
//   - shots: the rendered page as image tiles, with where its links are.
// Without a browser the HTML is fetched as is, and only the reader works.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile, rm, readdir, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { join, resolve, isAbsolute } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { DATA } from "./acp.mjs";
import { need } from "./setup.mjs";

const require = createRequire(join(DATA, "web", "package.json"));
// Herdr draws pictures from its own folder only, named from there.
export const SHOTS = "data/tern/shots";
export function shotsIn(home) {
  if (!home || !existsSync(join(home, "mods"))) throw new Error("Herdr's folder is missing");
  return join(home, SHOTS);
}
const WIDTH = 1100, TILE = 1400, MAX_HEIGHT = 14_000;
const MAX_HTML = 12 * 1024 * 1024, MAX_MARKDOWN = 200_000;

const BROWSERS = [
  process.env.HERDR_TERN_BROWSER,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
];

/** What someone typed or clicked, as a URL: http(s), a file path, or a bare host. */
export function address(target, cwd) {
  const text = String(target ?? "").trim().replace(/^["']|["']$/g, "");
  if (!text) throw new Error("Type an address or a file path");
  if (/^(https?|file):/i.test(text)) return new URL(text).href;
  if (/^[a-z]:[\\/]/i.test(text) || isAbsolute(text)) return pathToFileURL(text).href;
  const local = resolve(cwd || ".", text);
  if (existsSync(local)) return pathToFileURL(local).href;
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(text)) return new URL(`http://${text}`).href;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]|$)/.test(text) && !/^[^/]*\.(x?html?|pdf)$/i.test(text)) return new URL(`https://${text}`).href;
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) throw new Error("Only http, https and file addresses open here");
  throw new Error(`No such file: ${local}`);
}

/** HTML to Markdown: the article when the page has one, else its whole body. */
export function toMarkdown(html, url) {
  const { parseHTML } = require("linkedom");
  const { Readability } = require("@mozilla/readability");
  const Turndown = require("turndown");
  const { gfm } = require("turndown-plugin-gfm");
  const parse = () => {
    const { document } = parseHTML(/<html[\s>]/i.test(html) ? html : `<!doctype html><html><head></head><body>${html}</body></html>`);
    for (const el of document.querySelectorAll("script, style, noscript, template, iframe, svg, canvas, link")) el.remove();
    for (const [name, selector] of [["href", "a[href]"], ["src", "img[src]"]]) for (const el of document.querySelectorAll(selector)) {
      try {
        const absolute = new URL(el.getAttribute(name), url);
        if (/^(https?|file|mailto):$/.test(absolute.protocol)) el.setAttribute(name, absolute.href);
        else el.removeAttribute(name);
      } catch { el.removeAttribute(name); }
    }
    return document;
  };
  const document = parse();
  const title = (document.querySelector("title")?.textContent || document.querySelector("h1")?.textContent || "").trim().replace(/\s+/g, " ");
  const whole = document.body?.innerHTML ?? html;
  const wholeLength = (document.body?.textContent ?? "").trim().length;
  let article = null;
  try { article = new Readability(parse()).parse(); } catch {}
  // Readability is for articles: on a dashboard or an index page it drops most of the page.
  const good = article?.content && article.textContent.trim().length > Math.max(400, wholeLength * 0.3);
  const turndown = new Turndown({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", hr: "---" });
  turndown.use(gfm);
  turndown.addRule("image", {
    filter: "img",
    replacement: (_c, el) => {
      const src = el.getAttribute("src"), alt = (el.getAttribute("alt") ?? "").replace(/[[\]\n]/g, " ").trim();
      return !src ? "" : alt ? `[▣ ${alt}](${src.replace(/[()\s]/g, encodeURIComponent)})` : "";
    },
  });
  // A link around a whole card would put blocks inside [ ]: keep its words on one line.
  turndown.addRule("link", {
    filter: (el) => el.nodeName === "A" && el.getAttribute("href"),
    replacement: (content, el) => {
      const text = content.replace(/\s*\n+\s*/g, " ").replace(/^#+\s*/, "").trim();
      return text ? `[${text}](${el.getAttribute("href").replace(/[()\s]/g, (c) => "%" + c.charCodeAt(0).toString(16))})` : "";
    },
  });
  let markdown = turndown.turndown(good ? article.content : whole).replace(/\n{3,}/g, "\n\n").trim();
  if (markdown.length > MAX_MARKDOWN) markdown = markdown.slice(0, MAX_MARKDOWN) + "\n\n…";
  return { title: article?.title?.trim() || title, byline: good ? article.byline ?? null : null, article: Boolean(good), markdown };
}

class Cdp {
  static open(url) {
    return new Promise((ok, no) => {
      const ws = new WebSocket(url), cdp = new Cdp();
      cdp.ws = ws; cdp.n = 0; cdp.waiting = new Map(); cdp.listeners = new Set();
      ws.onopen = () => ok(cdp);
      ws.onerror = () => no(new Error("Couldn't reach the browser"));
      ws.onclose = () => { for (const w of cdp.waiting.values()) w.no(new Error("The browser closed")); cdp.waiting.clear(); };
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data), w = cdp.waiting.get(m.id);
        if (!w) { for (const f of cdp.listeners) f(m); return; }
        cdp.waiting.delete(m.id);
        if (m.error) w.no(new Error(m.error.message)); else w.ok(m.result);
      };
    });
  }
  send(method, params = {}, sessionId) {
    return new Promise((ok, no) => { const id = ++this.n; this.waiting.set(id, { ok, no }); this.ws.send(JSON.stringify({ id, method, params, sessionId })); });
  }
  once(method, sessionId, ms) {
    return new Promise((ok) => {
      const done = (value) => { clearTimeout(timer); this.listeners.delete(f); ok(value); };
      const f = (m) => { if (m.method === method && m.sessionId === sessionId) done(m.params); };
      const timer = setTimeout(() => done(null), ms);
      this.listeners.add(f);
    });
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LINKS = `(() => { const out = []; for (const a of document.querySelectorAll('a[href]')) {
  if (out.length >= 400) break; if (!/^(https?|file):/.test(a.href)) continue;
  const r = a.getBoundingClientRect(); if (r.width < 4 || r.height < 4) continue;
  out.push({ x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height), url: a.href }); }
  return out; })()`;

async function render(url, dark, dir) {
  const browser = BROWSERS.find((b) => b && existsSync(b));
  if (!browser) return null;
  const profile = await mkdtemp(join(tmpdir(), "herdr-tern-page-"));
  const proc = spawn(browser, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-sync", "--disable-background-networking", "--mute-audio", "--hide-scrollbars", `--window-size=${WIDTH},900`, "about:blank"], { stdio: "ignore", windowsHide: true });
  proc.on("error", () => {});
  let cdp;
  try {
    let port = null;
    for (let i = 0; i < 100 && !port; i++) {
      await sleep(100);
      port = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => null);
    }
    if (!port?.includes("\n")) throw new Error("The browser didn't start");
    const [number, path] = port.trim().split("\n");
    cdp = await Cdp.open(`ws://127.0.0.1:${number}${path.trim()}`);
    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    const page = (method, params) => cdp.send(method, params, sessionId);
    const evaluate = async (expression) => (await page("Runtime.evaluate", { expression, returnByValue: true })).result?.value;
    await page("Page.enable");
    await page("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }, { name: "prefers-reduced-motion", value: "reduce" }] });
    await page("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: 900, deviceScaleFactor: 1, mobile: false });
    const loaded = cdp.once("Page.loadEventFired", sessionId, 20_000);
    const nav = await page("Page.navigate", { url });
    if (nav.errorText) throw new Error(`${nav.errorText.replace(/^net::/, "")}: ${url}`);
    await loaded;
    await sleep(700); // what scripts draw right after load
    const html = String(await evaluate("document.documentElement.outerHTML") ?? "").slice(0, MAX_HTML);
    const finalUrl = await evaluate("location.href") ?? url;
    const height = Math.max(200, Math.min(MAX_HEIGHT, Number(await evaluate("Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)")) || 900));
    const links = await evaluate(LINKS) ?? [];
    await mkdir(dir, { recursive: true });
    const name = `${createHash("sha256").update(url).digest("hex").slice(0, 12)}-${Date.now().toString(36)}`;
    const shots = [];
    for (let y = 0; y < height; y += TILE) {
      const h = Math.min(TILE, height - y);
      const { data } = await page("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y, width: WIDTH, height: h, scale: 1 } });
      const file = `${name}-${shots.length}.png`;
      await writeFile(join(dir, file), Buffer.from(data, "base64"));
      shots.push({ path: `${SHOTS}/${file}`, y, w: WIDTH, h });
    }
    return { url: finalUrl, html, shots, width: WIDTH, height, links };
  } finally {
    await Promise.race([cdp?.send("Browser.close").catch(() => {}) ?? Promise.resolve(), sleep(2000)]);
    if (proc.exitCode == null) await Promise.race([new Promise((r) => proc.once("exit", r)), sleep(3000)]);
    if (proc.exitCode == null) proc.kill();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}

async function plain(url) {
  if (url.startsWith("file:")) return { url, html: await readFile(fileURLToPath(url), "utf8") };
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "Mozilla/5.0 (compatible; herdr-tern)" } });
  const type = r.headers.get("content-type") ?? "";
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}: ${url}`);
  if (!/html|xml|text/.test(type)) throw new Error(`Not a page (${type})`);
  return { url: r.url, html: (await r.text()).slice(0, MAX_HTML) };
}

const used = new Map(); // page -> {mark, files}: the files of this computer that it draws with
/** How a file stands now, with the styles, scripts and pictures an HTML page draws with: another text when one of them is
 *  another. Null when it isn't there, or isn't a file of this computer. */
export async function stamp(url) {
  if (!/^file:/i.test(url ?? "")) return null;
  const of = async (path) => { const s = await stat(path).catch(() => null); return s?.isFile() ? `${s.mtimeMs}:${s.size}` : null; };
  const path = fileURLToPath(url.split(/[?#]/)[0]), mark = await of(path);
  if (!mark || !/\.x?html?$/i.test(path)) return mark;
  let known = used.get(path);
  if (known?.mark !== mark) {
    const html = (await readFile(path, "utf8").catch(() => "")).slice(0, MAX_HTML), files = new Set();
    for (const m of html.matchAll(/<(?:link|script|img|source|iframe|video)\b[^>]*?\s(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
      if (files.size >= 60) break;
      try { const at = new URL(m[1] ?? m[2] ?? m[3], url); if (at.protocol === "file:") { at.search = at.hash = ""; files.add(fileURLToPath(at)); } } catch {}
    }
    if (used.size > 50) used.clear();
    used.set(path, known = { mark, files: [...files] });
  }
  return [mark, ...await Promise.all(known.files.map(of))].join("|");
}

/** Old screenshots go after a day. */
export async function sweep(dir) {
  for (const name of await readdir(dir).catch(() => [])) {
    const path = join(dir, name), s = await stat(path).catch(() => null);
    if (s && Date.now() - s.mtimeMs > 86_400_000) await rm(path, { force: true });
  }
}

export async function openPage(target, { cwd, dark, home } = {}) {
  need("web");
  const url = address(target, cwd);
  if (url.startsWith("file:")) {
    const s = await stat(fileURLToPath(url)).catch(() => null);
    if (!s?.isFile()) throw new Error(`No such file: ${fileURLToPath(url)}`);
  }
  let got = null, warning = null;
  try { got = await render(url, dark, shotsIn(home)); } catch (e) { warning = e.message; }
  if (!got) got = await plain(url).catch((e) => { throw new Error(warning ?? e.message); });
  const { html, ...rest } = got;
  return { warning, shots: [], links: [], ...rest, ...toMarkdown(html, got.url) };
}
