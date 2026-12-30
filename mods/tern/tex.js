// Finds the math in a message, and what is drawn with characters (sketch.js). Nothing here touches the app: it runs under `node` too.
//   parse(text) -> [{md} | {tex} | {sketch} | {flow, kind, mark, indent} | {table}]
//   reader()    -> the same for a text that grows, or that is read a slice at a time
// Text without math, a drawing or a table stays markdown, as one piece; only a block with inline math becomes `flow`: words
// and formulas laid out by hand (math.js), as the markdown view can't put a picture in a line.

import { BAR, DRAWN, PLAIN as LOOSE, sketch } from "./sketch.js";

const HAS = /\$|\\\(|\\\[|\\begin\{|^\s*(```|~~~)\s*math/m;
const BOX = /^\s*[┌╭╔┏][\u2500-\u257f]/;
const TABLE = /^[ \t]*\|[ \t:|]*-[ \t:|-]*$/m; // the line under a table's head
const ENV = /^\s*\\begin\{(equation|align|gather|multline|alignat|eqnarray|displaymath|math|flalign)(\*?)\}/;

/** Inline math in `s` outside code spans: [[start, end, tex]]. A price or a `$HOME` isn't one. */
export function inline(s) {
  const out = [];
  if (!s.includes("$") && !s.includes("\\(")) return out;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "`") {
      const run = /^`+/.exec(s.slice(i))[0], end = s.indexOf(run, i + run.length);
      i = end < 0 ? i + run.length - 1 : end + run.length - 1;
    } else if (c === "\\") {
      if (s[i + 1] === "(") {
        const end = s.indexOf("\\)", i + 2);
        if (end > 0 && s.slice(i + 2, end).trim()) { out.push([i, end + 2, s.slice(i + 2, end).trim()]); i = end + 1; continue; }
      }
      i++;
    } else if (c === "$") {
      if (s[i + 1] === "$") {
        const end = s.indexOf("$$", i + 2);
        if (end > 0 && s.slice(i + 2, end).trim()) { out.push([i, end + 2, s.slice(i + 2, end).trim()]); i = end + 1; } else i++;
        continue;
      }
      if (!s[i + 1] || /\s/.test(s[i + 1]) || /[A-Za-z0-9]/.test(s[i - 1] ?? "")) continue;
      let end = i + 1;
      while (end < s.length && s[end] !== "$") end += s[end] === "\\" ? 2 : 1;
      if (end >= s.length || /\s/.test(s[end - 1]) || /[A-Za-z0-9]/.test(s[end + 1] ?? "")) continue;
      const tex = s.slice(i + 1, end);
      if (tex.includes("`")) continue;
      out.push([i, end + 1, tex]);
      i = end;
    }
  }
  return out;
}

// ---- words of a line, with their style

const STYLES = [[/^\*\*(?=\S)([^]*?\S)\*\*/, "b"], [/^__(?=\S)([^]*?\S)__(?!\w)/, "b"], [/^~~(?=\S)([^]*?\S)~~/, "s"], [/^\*(?=\S)([^*]*?[^\s*])\*/, "i"], [/^_(?=\S)([^_]*?[^\s_])_(?!\w)/, "i"]];

const PLAIN = /[^\\`[*_~$]+/y; // nothing starts in here: taken in one go

function runs(s, style, out) {
  const formulas = inline(s);
  let text = "";
  const flush = () => { if (text) out.push({ text, ...style }); text = ""; };
  for (let i = 0; i < s.length;) {
    PLAIN.lastIndex = i;
    const easy = PLAIN.exec(s);
    if (easy) { text += easy[0]; i += easy[0].length; continue; }
    const m = formulas.find(([a]) => a === i);
    if (m) { flush(); out.push({ tex: m[2], ...style }); i = m[1]; continue; }
    const rest = s.slice(i);
    if (s[i] === "\\" && /[!-/:-@[-`{-~]/.test(s[i + 1] ?? "")) { text += s[i + 1]; i += 2; continue; }
    if (s[i] === "`") {
      const run = /^`+/.exec(rest)[0], end = rest.indexOf(run, run.length);
      if (end > 0) { flush(); out.push({ text: rest.slice(run.length, end).trim(), ...style, code: true }); i += end + run.length; continue; }
    }
    const link = s[i] === "[" ? /^\[([^\]]+)\]\(([^)\s]+)[^)]*\)/.exec(rest) : null;
    if (link) { flush(); runs(link[1], { ...style, url: link[2] }, out); i += link[0].length; continue; }
    const hit = "*_~".includes(s[i]) && !(s[i] === "_" && /\w/.test(s[i - 1] ?? "")) ? STYLES.map(([re, k]) => [re.exec(rest), k]).find(([r]) => r) : null;
    if (hit) { flush(); runs(hit[0][1], { ...style, [hit[1]]: true }, out); i += hit[0][0].length; continue; }
    text += s[i++];
  }
  flush();
}

/** A line as words: each word is a list of parts that stay together ("so ($x$), then" is [so] [(, x, ),] [then]). */
export function words(s) {
  const parts = [], out = [];
  runs(s.replace(/\s*\n\s*/g, " "), {}, parts);
  let word = [];
  const end = () => { if (word.length) out.push(word); word = []; };
  for (const p of parts) {
    if (p.tex != null) { word.push(p); continue; }
    if (p.code) { word.push(p); continue; }
    p.text.split(/(\s+)/).forEach((piece) => {
      if (!piece) return;
      if (/^\s/.test(piece)) return end();
      // A run of Chinese or Japanese has no spaces to break at.
      for (const bit of piece.match(/[\u3040-\u30ff\u3400-\u9fff][、。，．！？」』）]*|[^\u3040-\u30ff\u3400-\u9fff]+/g) ?? []) { if (/^[\u3040-\u30ff\u3400-\u9fff]/.test(bit)) end(); word.push({ ...p, text: bit }); }
    });
  }
  end();
  return out;
}

// ---- blocks

const cells = (line) => {
  const masked = inline(line), out = [""];
  for (let i = 0; i < line.length; i++) {
    const m = masked.find(([a]) => a === i);
    if (m) { out[out.length - 1] += line.slice(m[0], m[1]); i = m[1] - 1; } else if (line[i] === "\\" && line[i + 1] === "|") { out[out.length - 1] += "|"; i++; } else if (line[i] === "|") out.push(""); else out[out.length - 1] += line[i];
  }
  if (!out[0].trim()) out.shift();
  if (out.length && !out.at(-1).trim()) out.pop();
  return out.map((c) => c.trim());
};

const MOST = 400; // cells

export const parse = (text) => reader().read(text);

/**
 * Reads a text that grows without starting over. `read(text, spare)` gives its blocks, or null when
 * `spare()` said to stop: the same call goes on from there. What is read stays read as far as nothing
 * in it depended on the last line, which may still be growing.
 */
export function reader() {
  let seen = "", math = false, done = null, lines = null, sizes, i, out, plain, reach, fresh, at, upto;
  let kept = null; // where to go on when the text has grown: {at, blocks, plain, lines}

  const flush = () => { if (plain.some((l) => l.trim())) out.push({ md: plain.join("\n") }); plain = []; };
  const display = (tex) => { flush(); out.push({ tex: tex.trim() }); };
  const look = (j) => { if (j > reach) reach = j; };
  // What starts at line i and ends where `close` is found: its text and the line after it, or null while it's still being written.
  const until = (i, first, close) => {
    const got = [];
    for (let j = i, l = first; j < lines.length; l = lines[++j]) {
      look(j);
      const at = l.indexOf(close);
      if (at >= 0) return { tex: [...got, l.slice(0, at)].join("\n"), after: l.slice(at + close.length), next: j + 1 };
      if (j - i > 200) return null;
      got.push(l);
    }
    return null;
  };
  const leaf = (s) => inline(s).length > 0;

  function block() {
    const line = lines[i], fence = /^\s*(`{3,}|~{3,})\s*(\S*)/.exec(line);
    look(i);
    if (fence) {
      let j = i + 1;
      while (j < lines.length && !(lines[j].trim().startsWith(fence[1]) && !lines[j].trim().slice(fence[1].length).replaceAll(fence[1][0], ""))) j++;
      look(j);
      if (/^math$/i.test(fence[2]) && j < lines.length) display(lines.slice(i + 1, j).join("\n"));
      else {
        const drawn = j < lines.length && LOOSE.test(fence[2]) ? sketch(lines.slice(i + 1, j).join("\n")) : null;
        if (drawn) { flush(); out.push({ sketch: drawn }); } else for (const l of lines.slice(i, j + 1)) plain.push(l);
      }
      i = j + 1;
      return;
    }
    const open = /^(\s*(?:(?:[-*+]|\d+[.)])\s+)?(?:>\s*)?)(\$\$|\\\[)(.*)$/.exec(line);
    if (open) {
      const got = until(i, open[3], open[2] === "$$" ? "$$" : "\\]");
      if (got && got.tex.trim() && !/^\s*\S.*\$\$/.test(got.after)) {
        if (/\S/.test(open[1].replace(">", ""))) plain.push(open[1].trimEnd());
        display(got.tex.replace(/^\s*>\s?/gm, ""));
        i = got.next;
        if (/[^\s.,;。]/.test(got.after)) { lines[--i] = got.after.trim(); fresh = false; }
        return;
      }
    }
    if (BOX.test(line)) {
      // A box that was put in without a code block around it.
      let j = i + 1, whole = false;
      while (j < lines.length && /^\s*[\u2500-\u257f▼▲↓↑]/.test(lines[j])) whole = /^\s*[└╰╚┗]/.test(lines[j++]) || whole;
      look(j);
      const drawn = whole ? sketch(lines.slice(i, j).join("\n")) : null;
      if (drawn) { flush(); out.push({ sketch: drawn }); i = j; return; }
    }
    if (BAR.test(line)) {
      let j = i + 1;
      while (j < lines.length && BAR.test(lines[j])) j++;
      look(j);
      const drawn = sketch(lines.slice(i, j).join("\n"));
      if (drawn) { flush(); out.push({ sketch: drawn }); i = j; return; }
    }
    const env = ENV.exec(line);
    if (env) {
      const close = `\\end{${env[1]}${env[2]}}`, got = until(i, line, close);
      if (got) { display(got.tex + close); i = got.next; return; }
    }
    look(i + 1);
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? "") && (lines[i + 1] ?? "").includes("-")) {
      let j = i + 2;
      while (j < lines.length && /^\s*\|/.test(lines[j])) j++;
      look(j);
      const rows = lines.slice(i, j);
      const own = rows.filter((_, n) => n !== 1).map(cells), wide = own[0].length;
      // A very large one stays with the markdown view, which is quicker.
      if (rows.some(leaf) || (wide > 0 && wide * own.length <= MOST)) {
        flush();
        const even = own.map((r) => Array.from({ length: wide }, (_, n) => r[n] ?? ""));
        out.push({ table: even.map((r) => r.map(words)), raw: even, sides: cells(rows[1]).map((c) => (/^:.*:$/.test(c) ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : null)) });
      } else plain.push(...rows);
      i = j;
      return;
    }
    if (!line.trim()) { plain.push(line); i++; return; }
    // One block of words: a heading and a rule are a line; the rest go on until something else starts.
    const head = /^(\s*)(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line), item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line), quote = /^\s*>\s?(.*)$/.exec(line);
    let j = i + 1;
    if (!head) while (j < lines.length && lines[j].trim() && !/^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|```|~~~|\||\$\$|\\\[|\\begin\{|[┌╭╔┏][\u2500-\u257f])/.test(lines[j]) && !BAR.test(lines[j]) && (Boolean(quote) === /^\s*>/.test(lines[j]))) j++;
    look(j);
    const body = [head ? head[3] : item ? item[3] : quote ? quote[1] : line, ...lines.slice(i + 1, j).map((l) => (quote ? l.replace(/^\s*>\s?/, "") : l))].join("\n");
    if (!leaf(body)) plain.push(...lines.slice(i, j));
    else {
      flush();
      out.push({ flow: words(body.replace(/^\[[ xX]\]\s/, "")), kind: head ? `h${head[2].length}` : item ? "li" : quote ? "quote" : "p", mark: item ? (/\d/.test(item[2]) ? item[2] : "•") : null, indent: item ? Math.min(6, Math.floor(item[1].replaceAll("\t", "  ").length / 2)) : 0 });
    }
    i = j;
  }

  return {
    get seen() { return seen; },
    read(text, spare = null) {
      if (text !== seen) {
        const more = text.startsWith(seen);
        if (!more) { math = false; kept = null; }
        // Math may begin in what came, or at the end of what was there.
        if (!math) { const came = more ? text.slice(Math.max(0, seen.length - 200)) : text; math = HAS.test(came) || DRAWN.test(came) || TABLE.test(came); }
        seen = text; done = lines = null;
      } else if (done) return done;
      if (!math) return done = [{ md: text }];
      if (!lines) {
        at = kept?.at ?? 0;
        out = kept?.blocks ?? [];
        plain = kept?.plain ?? [];
        if (kept) { out.length = kept.count; plain.length = kept.lines; }
        lines = text.slice(at).split("\n");
        sizes = lines.map((l) => l.length + 1);
        i = upto = 0;
        reach = -1;
        fresh = true;
      }
      while (i < lines.length) {
        if (fresh && reach < lines.length - 1) {
          while (upto < i) at += sizes[upto++];
          kept = { at, blocks: out, count: out.length, plain, lines: plain.length };
        }
        if (spare && !spare()) return null;
        fresh = true;
        block();
      }
      flush();
      lines = null;
      return done = out;
    },
  };
}

const found = new WeakMap(); // block -> its formulas

/** Every formula in what `parse` gave: [{tex, display}]. */
export function formulas(blocks) {
  const out = [];
  for (const b of blocks) {
    if (b.md != null) continue;
    let own = found.get(b);
    if (!own) {
      found.set(b, own = b.tex != null ? [{ tex: b.tex, display: true }] : []);
      for (const line of b.flow ? [b.flow] : b.table ? b.table.flat() : []) for (const w of line) for (const p of w) if (p.tex != null) own.push({ tex: p.tex, display: false });
    }
    for (const f of own) out.push(f);
  }
  return out;
}
