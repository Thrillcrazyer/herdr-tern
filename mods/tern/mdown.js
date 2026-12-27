// A Markdown file in blocks, as GitHub reads it. What Herdr's own view draws well stays `md`; what it can't is taken out:
// headings with their line, alerts, code, pictures, formulas, folds, footnotes, what is centered, and the lines at the top of a file.

const KINDS = "note|tip|important|warning|caution", ALERT = new RegExp(`^\\s*\\[!(${KINDS})\\]\\s*$`, "i");
const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`]*)$/, HEAD = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/, DEF = /^ {0,3}\[([^\]^][^\]]*)\]:\s*<?([^\s>]+)>?/;
const EMOJI = { rocket: "🚀", sparkles: "✨", bug: "🐛", fire: "🔥", tada: "🎉", warning: "⚠️", white_check_mark: "✅", heavy_check_mark: "✔️", x: "❌", star: "⭐", star2: "🌟", heart: "❤️", bulb: "💡", memo: "📝", pencil: "📝", book: "📖", books: "📚", zap: "⚡", lock: "🔒", key: "🔑", wrench: "🔧", hammer: "🔨", gear: "⚙️", package: "📦", art: "🎨", construction: "🚧", link: "🔗", eyes: "👀", "+1": "👍", thumbsup: "👍", "-1": "👎", clap: "👏", pray: "🙏", wave: "👋", smile: "😄", thinking: "🤔", point_right: "👉", arrow_right: "➡️", information_source: "ℹ️", question: "❓", exclamation: "❗", computer: "💻", chart_with_upwards_trend: "📈", mag: "🔍", clock: "🕐", checkered_flag: "🏁", robot: "🤖", brain: "🧠", globe_with_meridians: "🌐", recycle: "♻️", trophy: "🏆" };
const LOW = "₀₁₂₃₄₅₆₇₈₉", HIGH = "⁰¹²³⁴⁵⁶⁷⁸⁹";

const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag); return m ? m[1] ?? m[2] ?? m[3] : null; };
const plain = (s) => s.replace(/<[^>]+>/g, "").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*`~]/g, "").trim();
/** The name GitHub gives a heading, for `#links`. */
export const slug = (s) => plain(s).toLowerCase().replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "").replace(/\s/g, "-");

const PICTURE = /\[!\[([^\]]*)\](?:\(\s*<?([^\s)>]+)>?[^)]*\)|\[([^\]]*)\])\]\(\s*<?([^\s)>]*)>?[^)]*\)|!\[([^\]]*)\](?:\(\s*<?([^\s)>]+)>?[^)]*\)|\[([^\]]*)\])|<a\b([^>]*)>\s*(<img\b[^>]*>)\s*<\/a>|(<img\b[^>]*>)/gi;
function pictureOf(m, defs) {
  const tag = m[9] ?? m[10];
  if (tag) return { src: attr(tag, "src"), alt: attr(tag, "alt") ?? "", width: attr(tag, "width"), height: attr(tag, "height"), link: m[9] ? attr(m[8], "href") : null };
  const alt = m[1] ?? m[5] ?? "", ref = m[3] ?? m[7];
  return { src: m[2] ?? m[6] ?? defs.get((ref || alt).toLowerCase()) ?? null, alt, link: m[4] || null };
}
/** The pictures of a line that has nothing else, or null. */
function picturesIn(line, defs) {
  if (!/!\[|<img/i.test(line)) return null;
  const list = [], rest = line.replace(PICTURE, (...m) => { list.push(pictureOf(m, defs)); return ""; });
  return list.length && list.every((p) => p.src) && !rest.replace(/<\/?(picture|source|br)\b[^>]*>|&nbsp;/gi, "").trim() ? list : null;
}

/** What the view doesn't know, as something it does; code is left alone. */
const tidy = (s, defs) => s.split(/(^ *(?:```|~~~)[\s\S]*?^ *(?:```|~~~) *$|(?<!`)(`+)(?!`)[^\n]*?(?<!`)\2(?!`))/m).map((part, i) => (i % 3 === 2 ? "" : i % 3 === 1 ? part : part
  .replace(PICTURE, (...m) => { const p = pictureOf(m, defs); return p.src ? `[${p.alt || p.src.split("/").pop()}](${p.link || p.src})` : m[0]; })
  .replace(/<kbd>([^<`]*)<\/kbd>/gi, "`$1`").replace(/<(sub|sup)>(\d+)<\/\1>/gi, (_m, k, n) => [...n].map((d) => (k.toLowerCase() === "sub" ? LOW : HIGH)[d]).join(""))
  .replace(/:([a-z0-9_+-]+):/g, (m, name) => (Object.hasOwn(EMOJI, name) ? EMOJI[name] : m))
  .replace(/\[\^([^\]\s]+)\]/g, (m, name) => { const notes = defs.notes, k = name.toLowerCase(); if (!notes?.has(k)) return m; if (!defs.order.includes(k)) defs.order.push(k); return [...String(defs.order.indexOf(k) + 1)].map((d) => HIGH[d]).join(""); })
  .replace(/<!--[\s\S]*?-->/g, ""))).join("");

/** [{md} | {head, md, slug} | {alert, list} | {code, lang} | {pictures} | {tex} | {fold, open, list} | {front} | {notes: [md]}], each with `center` where it is. */
export function split(text) {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n"), defs = new Map(), names = new Map(), out = [], notes = defs.notes = new Map();
  defs.order = []; // the footnotes, as the text comes to them
  let from = 0;
  if (/^---\s*$/.test(lines[0])) {
    const end = lines.findIndex((l, i) => i > 0 && i < 200 && /^(---|\.\.\.)\s*$/.test(l)), rows = [];
    if (end > 1 && lines.slice(1, end).some((l) => /^[\w-]+\s*:/.test(l))) {
      for (const l of lines.slice(1, end)) {
        const m = /^([\w-]+)\s*:\s*(.*)$/.exec(l);
        if (m) rows.push([m[1], m[2].replace(/^(["'])(.*)\1$/, "$2")]);
        else if (rows.length && l.trim()) { const last = rows[rows.length - 1], more = l.trim().replace(/^- /, ""); last[1] = last[1] && !/^[|>]-?$/.test(last[1]) ? `${last[1]}, ${more}` : more; }
      }
      out.push({ front: rows });
      from = end + 1;
    }
  }
  const body = [];
  for (let i = from, fence = null; i < lines.length; i++) {
    const f = /^\s*(`{3,}|~{3,})/.exec(lines[i])?.[1];
    if (fence) { if (f && f[0] === fence[0] && f.length >= fence.length) fence = null; } else if (f) fence = f;
    else {
      const note = /^ {0,3}\[\^([^\]\s]+)\]:\s*(.*)$/.exec(lines[i]);
      if (note) {
        const all = [note[2]];
        while (/^(\s{2,}|\t)\S/.test(lines[i + 1] ?? "")) all.push(lines[++i].trim());
        notes.set(note[1].toLowerCase(), all.join("\n"));
        continue;
      }
      const d = DEF.exec(lines[i]); if (d) { defs.set(d[1].toLowerCase(), d[2]); continue; }
    }
    body.push(lines[i]);
  }
  out.push(...blocks(body, defs, names));
  const said = [];
  for (let i = 0; i < defs.order.length; i++) said.push(tidy(notes.get(defs.order[i]), defs)); // one may name another
  return said.length ? [...out, { notes: said }] : out;
}

function blocks(lines, defs, names, center = false) {
  const out = [], sides = [];
  let buf = [];
  const mid = () => (sides.length ? sides[sides.length - 1] : center);
  const put = (b) => { flush(); out.push(mid() ? { ...b, center: true } : b); };
  const say = (s) => {
    const md = tidy(s, defs).replace(/^\n+|\s+$/g, "");
    if (!md) return;
    const used = [...defs].filter(([k]) => md.toLowerCase().includes(`[${k}]`)).map(([k, url]) => `[${k}]: ${url}`);
    out.push({ md: used.length ? `${md}\n\n${used.join("\n")}` : md, ...(mid() ? { center: true } : {}) });
  };
  const flush = () => {
    const s = buf.join("\n").replace(/^\n+/, "").replace(/\$`([^`\n]+)`\$/g, "$$$1$$");
    buf = [];
    if (!/\$[^\s$]/.test(s.replace(/`[^`]*`/g, ""))) return say(s);
    // A paragraph with a formula is drawn by math.js, those around it aren't.
    let rest = [];
    for (const p of s.split(/\n{2,}/)) {
      if (/^[^\s`~|>]/.test(p) && /\$[^\s$]/.test(p.replace(/`[^`]*`/g, ""))) { say(rest.join("\n\n")); rest = []; const n = out.length; say(p); if (out.length > n) out[n].math = true; } else rest.push(p);
    }
    say(rest.join("\n\n"));
  };
  const head = (level, md) => { const s = slug(md), n = names.get(s) ?? 0; names.set(s, n + 1); put({ head: level, md: tidy(md, defs), slug: n ? `${s}-${n}` : s }); };
  let i = 0;
  /** The lines up to the one that ends what line `i` begins; `i` is then at that one. */
  const until = (end) => { const got = []; for (i++; i < lines.length && !end(lines[i]); i++) got.push(lines[i]); return got; };

  for (; i < lines.length; i++) {
    const above = lines[i - 1];
    let line = lines[i];
    const blank = !buf.length || !buf[buf.length - 1].trim();
    const inner = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (inner) {
      const ends = (l) => { const f = /^\s*(`{3,}|~{3,})\s*$/.exec(l)?.[1]; return Boolean(f && f[0] === inner[0] && f.length >= inner.length); }, top = /^\S/.test(line) ? FENCE.exec(line) : null;
      const code = until(ends);
      if (!top) buf.push(line, ...code, lines[i] ?? inner);
      else if (top[2].trim() === "math") put({ tex: code.join("\n").trim() });
      else put({ code: code.join("\n"), lang: top[2].trim().split(/[\s,{]/)[0].toLowerCase() });
      continue;
    }
    if (/^ {4}|^\t/.test(line) && !sides.length) { buf.push(line); continue; } // code, or what belongs to a list
    const h = HEAD.exec(line);
    if (h) { head(h[1].length, h[2] ?? ""); continue; }
    if (blank && line.trim() && /^ {0,3}(=+|-{2,})\s*$/.test(lines[i + 1] ?? "") && !/^\s*([-+*>|<]|\d+[.)]\s)/.test(line)) { head(lines[++i].trim()[0] === "=" ? 1 : 2, line.trim()); continue; }
    if (/^ {0,3}>/.test(line)) {
      const quote = [];
      for (; i < lines.length && /^ {0,3}>/.test(lines[i]); i++) quote.push(lines[i].replace(/^ {0,3}> ?/, ""));
      i--;
      const kind = ALERT.exec(quote[0])?.[1].toLowerCase();
      if (kind) put({ alert: kind, list: blocks(quote.slice(1), defs, names) });
      else buf.push(...(blank ? [] : [""]), ...quote.map((l) => `> ${l}`));
      continue;
    }
    if (/^\s*\$\$/.test(line)) {
      const one = /^\s*\$\$(.+?)\$\$\s*$/.exec(line);
      if (one) { put({ tex: one[1].trim() }); continue; }
      const close = lines.findIndex((l, n) => n > i && /\$\$\s*$/.test(l));
      if (close > 0) { put({ tex: [line.replace(/^\s*\$\$/, ""), ...lines.slice(i + 1, close), lines[close].replace(/\$\$\s*$/, "")].join("\n").trim() }); i = close; continue; }
    }
    if (/^\s*</.test(line)) {
      if (/^\s*<!--/.test(line)) {
        while (!/-->/.test(line) && i + 1 < lines.length) line = lines[++i];
        const rest = /-->/.test(line) ? line.slice(line.indexOf("-->") + 3) : "";
        if (rest.trim()) lines[i--] = rest;
        continue;
      }
      // A tag over several lines, and a link around a picture, as one line.
      for (let n = 0; n < 12 && i + 1 < lines.length && (/<[a-z][^>]*$/i.test(line) || (/^\s*<(a|picture)\b/i.test(line) && !/<\/(a|picture)>/i.test(line))); n++) line = `${line} ${lines[++i].trim()}`;
      const fold = /^\s*<details\b([^>]*)>(.*)$/i.exec(line);
      if (fold) {
        let deep = 1;
        const all = [fold[2]];
        if (/<\/details>/i.test(fold[2])) deep = 0;
        while (deep && ++i < lines.length) { deep += (lines[i].match(/<details\b/gi)?.length ?? 0) - (lines[i].match(/<\/details>/gi)?.length ?? 0); all.push(lines[i]); }
        const whole = all.join("\n").replace(/<\/details>\s*$/i, ""), sum = /<summary\b[^>]*>([\s\S]*?)<\/summary>/i.exec(whole);
        put({ fold: plain(sum?.[1] ?? "Details").replace(/\s+/g, " "), open: /\bopen\b/i.test(fold[1]), list: blocks((sum ? whole.replace(sum[0], "\n") : whole).split("\n"), defs, names) });
        continue;
      }
      const title = /^\s*<h([1-6])\b([^>]*)>/i.exec(line);
      if (title) {
        while (!/<\/h[1-6]>/i.test(line) && i + 1 < lines.length) line += ` ${lines[++i].trim()}`;
        const text = line.replace(/^\s*<h[1-6]\b[^>]*>/i, "").replace(/<\/h[1-6]>.*$/i, "").replace(/<br\s*\/?>/gi, " ").trim(), rest = /<\/h[1-6]>(.*)$/i.exec(line)?.[1] ?? "";
        flush();
        sides.push(mid() || /center/i.test(attr(title[2], "align") ?? ""));
        const shown = picturesIn(text, defs);
        if (shown) put({ pictures: shown }); else head(Number(title[1]), text);
        sides.pop();
        if (rest.trim()) lines[i--] = rest;
        continue;
      }
      const box = /^\s*<(\/?)(div|p|center)\b([^>]*)>(.*)$/i.exec(line);
      if (box) {
        flush();
        if (box[1]) sides.pop(); else sides.push(mid() || box[2].toLowerCase() === "center" || /center/i.test(attr(box[3], "align") ?? ""));
        if (box[4].trim()) lines[i--] = box[4];
        continue;
      }
      if (/^\s*(<br\s*\/?>\s*)+$/i.test(line)) { buf.push(""); continue; }
      if (/^\s*<hr\b[^>]*>\s*$/i.test(line)) { buf.push("", "---", ""); continue; }
    }
    if (sides.length) {
      const end = /^(.*?\S.*?)(<\/(?:div|p|center)>.*)$/i.exec(line);
      if (end) { lines[i] = end[2]; lines.splice(i, 0, end[1]); line = end[1]; }
    }
    const shown = blank || /^\s*</.test(line) ? picturesIn(line, defs) : null;
    if (shown) {
      flush();
      const last = out[out.length - 1];
      if (last?.pictures && above?.trim()) last.pictures.push(...shown); else put({ pictures: shown });
      continue;
    }
    buf.push(line);
  }
  flush();
  return out;
}

/** Every block, with those inside others. */
export const flat = (list) => list.flatMap((b) => [b, ...(b.list ? flat(b.list) : [])]);

/** Where a link of the file at `path` leads: {url} | {path} | {root: from the top of the repository} | {slug}, or null. */
export function lead(path, link) {
  const s = String(link ?? "").trim();
  if (/^(https?|mailto):/i.test(s)) return { url: s };
  if (s.startsWith("//")) return { url: `https:${s}` };
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) || s.includes("\\")) return null;
  const read = (x) => { try { return decodeURIComponent(x); } catch { return x; } }, [file, name] = [s.split(/[?#]/)[0], /#(.*)$/.exec(s)?.[1]];
  if (!file) return name ? { slug: read(name).toLowerCase() } : null;
  const line = /^L(\d+)/.exec(name ?? "")?.[1], more = line ? { line: Number(line) } : {};
  if (file.startsWith("/")) return { root: read(file).slice(1), ...more };
  const at = path.replaceAll("\\", "/").split("/").slice(0, -1);
  for (const part of read(file).split("/")) if (part === "..") { if (at.length > 1) at.pop(); } else if (part && part !== ".") at.push(part);
  return { path: at.join("/"), ...more };
}
