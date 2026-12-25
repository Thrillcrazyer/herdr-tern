// Finds the math in a message. Nothing here touches the app: it runs under `node` too.
//   parse(text) -> [{md} | {tex} | {flow, kind, mark, indent} | {table}]
// Text without math stays markdown, as one piece; only a block with inline math becomes `flow`: words
// and formulas laid out by hand (math.js), as the markdown view can't put a picture in a line.

const HAS = /\$|\\\(|\\\[|\\begin\{|^\s*(```|~~~)\s*math/m;
const ENV = /^\s*\\begin\{(equation|align|gather|multline|alignat|eqnarray|displaymath|math|flalign)(\*?)\}/;

/** Inline math in `s` outside code spans: [[start, end, tex]]. A price or a `$HOME` isn't one. */
export function inline(s) {
  const out = [];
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

function runs(s, style, out) {
  const formulas = inline(s);
  let text = "";
  const flush = () => { if (text) out.push({ text, ...style }); text = ""; };
  for (let i = 0; i < s.length;) {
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

export function parse(text) {
  if (!HAS.test(text)) return [{ md: text }];
  const lines = text.split("\n"), out = [];
  let plain = [];
  const flush = () => { if (plain.some((l) => l.trim())) out.push({ md: plain.join("\n") }); plain = []; };
  const display = (tex) => { flush(); out.push({ tex: tex.trim() }); };
  // What starts at line i and ends where `close` is found: its text and the line after it, or null while it's still being written.
  const until = (i, first, close) => {
    const got = [];
    for (let j = i, l = first; j < lines.length; l = lines[++j]) {
      const at = l.indexOf(close);
      if (at >= 0) return { tex: [...got, l.slice(0, at)].join("\n"), after: l.slice(at + close.length), next: j + 1 };
      if (j - i > 200) return null;
      got.push(l);
    }
    return null;
  };
  const leaf = (s) => inline(s).length > 0;
  for (let i = 0; i < lines.length;) {
    const line = lines[i], fence = /^\s*(`{3,}|~{3,})\s*(\S*)/.exec(line);
    if (fence) {
      let j = i + 1;
      while (j < lines.length && !(lines[j].trim().startsWith(fence[1]) && !lines[j].trim().slice(fence[1].length).replaceAll(fence[1][0], ""))) j++;
      if (/^math$/i.test(fence[2]) && j < lines.length) display(lines.slice(i + 1, j).join("\n"));
      else plain.push(...lines.slice(i, j + 1));
      i = j + 1;
      continue;
    }
    const open = /^(\s*(?:(?:[-*+]|\d+[.)])\s+)?(?:>\s*)?)(\$\$|\\\[)(.*)$/.exec(line);
    if (open) {
      const got = until(i, open[3], open[2] === "$$" ? "$$" : "\\]");
      if (got && got.tex.trim() && !/^\s*\S.*\$\$/.test(got.after)) {
        if (/\S/.test(open[1].replace(">", ""))) plain.push(open[1].trimEnd());
        display(got.tex.replace(/^\s*>\s?/gm, ""));
        i = got.next;
        if (/[^\s.,;。]/.test(got.after)) { lines[--i] = got.after.trim(); }
        continue;
      }
    }
    const env = ENV.exec(line);
    if (env) {
      const close = `\\end{${env[1]}${env[2]}}`, got = until(i, line, close);
      if (got) { display(got.tex + close); i = got.next; continue; }
    }
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? "") && (lines[i + 1] ?? "").includes("-")) {
      let j = i + 2;
      while (j < lines.length && /^\s*\|/.test(lines[j])) j++;
      const rows = lines.slice(i, j);
      if (rows.some(leaf)) { flush(); out.push({ table: rows.filter((_, n) => n !== 1).map((r) => cells(r).map(words)) }); } else plain.push(...rows);
      i = j;
      continue;
    }
    if (!line.trim()) { plain.push(line); i++; continue; }
    // One block of words: a heading and a rule are a line; the rest go on until something else starts.
    const head = /^(\s*)(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line), item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line), quote = /^\s*>\s?(.*)$/.exec(line);
    let j = i + 1;
    if (!head) while (j < lines.length && lines[j].trim() && !/^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|```|~~~|\||\$\$|\\\[|\\begin\{)/.test(lines[j]) && (Boolean(quote) === /^\s*>/.test(lines[j]))) j++;
    const body = [head ? head[3] : item ? item[3] : quote ? quote[1] : line, ...lines.slice(i + 1, j).map((l) => (quote ? l.replace(/^\s*>\s?/, "") : l))].join("\n");
    if (!leaf(body)) plain.push(...lines.slice(i, j));
    else {
      flush();
      out.push({ flow: words(body.replace(/^\[[ xX]\]\s/, "")), kind: head ? `h${head[2].length}` : item ? "li" : quote ? "quote" : "p", mark: item ? (/\d/.test(item[2]) ? item[2] : "•") : null, indent: item ? Math.min(6, Math.floor(item[1].replaceAll("\t", "  ").length / 2)) : 0 });
    }
    i = j;
  }
  flush();
  return out;
}

/** Every formula in what `parse` gave: [{tex, display}]. */
export function formulas(blocks) {
  const out = [];
  for (const b of blocks) {
    if (b.tex != null) out.push({ tex: b.tex, display: true });
    for (const line of b.flow ? [b.flow] : b.table ? b.table.flat() : []) for (const w of line) for (const p of w) if (p.tex != null) out.push({ tex: p.tex, display: false });
  }
  return out;
}
