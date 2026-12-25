// TeX as pictures: MathJax draws each formula once, as an SVG in one color that the panel tints.
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA } from "./acp.mjs";
import { need } from "./setup.mjs";

const EX = 0.431; // MathJax's own ex for its TeX font, in em
const known = new Map();
let engine = null;

function load() {
  if (engine) return engine;
  need("math");
  const require = createRequire(join(DATA, "math", "package.json"));
  const { mathjax } = require("mathjax-full/js/mathjax.js"), { TeX } = require("mathjax-full/js/input/tex.js"), { SVG } = require("mathjax-full/js/output/svg.js");
  const { liteAdaptor } = require("mathjax-full/js/adaptors/liteAdaptor.js"), { RegisterHTMLHandler } = require("mathjax-full/js/handlers/html.js");
  const { AllPackages } = require("mathjax-full/js/input/tex/AllPackages.js");
  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  // `require` and `autoload` would load files named by the text; `html` (\href, \style) has no use here.
  const packages = AllPackages.filter((p) => !["require", "autoload", "html", "configmacros", "bussproofs"].includes(p));
  engine = (tex, display) => {
    // A document for each: a \def or \label in one message must not change another.
    const doc = mathjax.document("", { InputJax: new TeX({ packages, maxBuffer: 20_000, maxMacros: 2_000 }), OutputJax: new SVG({ fontCache: "none", unknownFamily: "Malgun Gothic, Apple SD Gothic Neo, Noto Sans CJK KR, sans-serif" }) });
    return adaptor.innerHTML(doc.convert(tex, { display, em: 16, ex: 16 * EX, containerWidth: 1280 }));
  };
  return engine;
}

/** An equation's number is set beside it: MathJax would stretch the picture to the page for it. */
const plain = (tex) => tex.replace(/\\label\s*\{[^{}]*\}/g, "").replace(/\\tag\*\s*\{([^{}]*)\}/g, "\\qquad\\text{$1}").replace(/\\tag\s*\{([^{}]*)\}/g, "\\qquad\\text{($1)}");

/** items: [{tex, display}]. Each answer: {file (in Herdr's home), w, h, depth} in em, or {error}. */
export function math({ items = [], home }) {
  if (typeof home !== "string" || !existsSync(home)) throw new Error("No home folder");
  const dir = join(home, "data", "tern", "math");
  return { items: items.slice(0, 200).map(({ tex, display }) => {
    if (typeof tex !== "string" || tex.length > 8000) return { error: "Too long" };
    const id = createHash("sha256").update(`4\0${display ? 1 : 0}\0${tex}`).digest("hex").slice(0, 24), file = join(dir, `${id}.svg`), side = join(dir, `${id}.json`);
    if (known.has(id) && existsSync(file)) return known.get(id);
    try { const old = JSON.parse(readFileSync(side, "utf8")); if (existsSync(file)) { known.set(id, old); return old; } } catch {}
    let svg;
    try { svg = load()(plain(tex), Boolean(display)); } catch (e) { if (e.need) throw e; return { error: e.message }; }
    const wrong = /data-mjx-error="([^"]*)/.exec(svg)?.[1];
    if (wrong) return { error: wrong };
    // The viewBox is in thousandths of an em, its y from the baseline.
    const box = /^<svg[^>]* viewBox="([^"]+)"/.exec(svg)?.[1].split(/\s+/).map(Number) ?? [];
    const w = box[2] / 1000, h = box[3] / 1000, depth = Math.max(0, (box[1] + box[3]) / 1000);
    if (!(w > 0 && h > 0)) return { error: "No size" };
    svg = svg.replace(/currentColor/g, "#000");
    if (!/^<svg[^>]* xmlns=/.test(svg)) svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
    const value = { file: `data/tern/math/${id}.svg`, w, h, depth };
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, svg);
    writeFileSync(side, JSON.stringify(value));
    known.set(id, value);
    return value;
  }) };
}
