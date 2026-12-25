// A file's diff as lines to draw: what is folded, which words changed inside a line, where a long line breaks,
// and the two sides beside each other. Runs under `node` too.
const AROUND = 3, WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u;

const untab = (s) => (s.includes("\t") ? s.replace(/[^\t]*\t/g, (x) => x.slice(0, -1).padEnd(x.length - 1 + 4 - ((x.length - 1) % 4))) : s);

/** Which removed line became which added one: the most alike, in order. */
function pairs(old, now) {
  const m = old.length, n = now.length, w = n + 1;
  if (m === n || !n || m * n > 2500) return old.slice(0, n).map((a, i) => [a, now[i]]);
  const cut = (r) => r.s.slice(0, 400).match(/[\p{L}\p{N}_$]+|[^\s\p{L}\p{N}_$]/gu) ?? [], x = old.map(cut), y = now.map(cut);
  const weight = (c) => (/[\p{L}\p{N}_$]/u.test(c) ? 3 : 1), sum = (l) => l.reduce((k, c) => k + weight(c), 0), sx = x.map(sum), sy = y.map(sum); // brackets say little
  const alike = (a, b, whole) => {
    const left = new Map();
    for (const c of a) left.set(c, (left.get(c) ?? 0) + 1);
    let both = 0;
    for (const c of b) if (left.get(c) > 0) { both += weight(c); left.set(c, left.get(c) - 1); }
    const all = (2 * both) / (whole || 1);
    return all > 0.4 ? all : 0;
  };
  const score = x.map((a, i) => y.map((b, j) => alike(a, b, sx[i] + sy[j]))), best = new Float32Array((m + 1) * w);
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) best[i * w + j] = Math.max(best[(i + 1) * w + j], best[i * w + j + 1], score[i][j] ? score[i][j] + best[(i + 1) * w + j + 1] : 0);
  const out = [];
  for (let i = 0, j = 0; i < m && j < n;) {
    if (best[i * w + j] === best[(i + 1) * w + j]) i++;
    else if (best[i * w + j] === best[i * w + j + 1]) j++;
    else out.push([old[i++], now[j++]]);
  }
  return out;
}

/** Readies parseDiff's rows: `v` is the text shown, `pair` the line a changed one stands against. */
export function ready(rows) {
  for (let i = 0; i < rows.length; i++) {
    rows[i].v = untab(rows[i].s.length > 2000 ? `${rows[i].s.slice(0, 2000)}…` : rows[i].s);
    if (rows[i].t !== "-" || rows[i - 1]?.t === "-") continue;
    let mid = i, end;
    while (rows[mid]?.t === "-") mid++;
    for (end = mid; rows[end]?.t === "+"; end++);
    for (const [a, b] of pairs(rows.slice(i, mid), rows.slice(mid, end))) { a.pair = b; b.pair = a; }
  }
  return rows;
}

/** The parts of `a` and of `b` that differ, as [[from, to], …] each. Null: too little in common to be the same line. */
export function words(a, b) {
  const cut = (s) => s.match(/[\p{L}\p{N}_$]+|\s+|./gu) ?? [];
  const x = cut(a), y = cut(b);
  let head = 0, tail = 0;
  while (head < x.length && head < y.length && x[head] === y[head]) head++;
  while (tail < x.length - head && tail < y.length - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++;
  const m = x.length - head - tail, n = y.length - head - tail, w = n + 1;
  const kx = x.map((_, i) => i < head || i >= x.length - tail), ky = y.map((_, i) => i < head || i >= y.length - tail);
  if (m && n && m * n <= 40_000) {
    const lcs = new Uint16Array((m + 1) * w);
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) lcs[i * w + j] = x[head + i] === y[head + j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
    for (let i = 0, j = 0; i < m && j < n;) {
      if (x[head + i] === y[head + j]) kx[head + i++] = ky[head + j++] = true;
      else if (lcs[(i + 1) * w + j] >= lcs[i * w + j + 1]) i++; else j++;
    }
  }
  const same = x.reduce((sum, s, i) => sum + (kx[i] ? s.trim().length : 0), 0), most = Math.max(a.replace(/\s/g, "").length, b.replace(/\s/g, "").length);
  if (most && same / most < 0.3) return null;
  const spans = (list, keep) => {
    const out = [];
    let at = 0;
    list.forEach((s, i) => {
      // A space between two changed words belongs to them.
      const changed = !keep[i] || (!s.trim() && i > 0 && i + 1 < list.length && !keep[i - 1] && !keep[i + 1]);
      if (changed) { if (out.length && out.at(-1)[1] === at) out.at(-1)[1] = at + s.length; else out.push([at, at + s.length]); }
      at += s.length;
    });
    return out;
  };
  return [spans(x, kx), spans(y, ky)];
}

/** A line's changed parts; the whole line's own color says the rest. */
export function marks(r) {
  if (!r.pair) return [];
  if (r.marks === undefined) {
    const [old, now] = r.t === "-" ? [r, r.pair] : [r.pair, r], w = old.v.length + now.v.length > 3000 ? null : words(old.v, now.v);
    old.marks = w?.[0] ?? []; now.marks = w?.[1] ?? [];
  }
  return r.marks;
}

/** Cuts colored pieces at the changed parts: [{text, tone, on}] from `from` to `to` of the line. */
export function cutPieces(pieces, spans, from, to) {
  const out = [];
  let at = 0;
  for (const p of pieces) {
    const end = Math.min(to, at + p.text.length);
    for (let i = Math.max(from, at); i < end;) {
      const s = spans.find((x) => x[1] > i), on = Boolean(s && s[0] <= i), next = Math.min(end, s ? (on ? s[1] : s[0]) : end);
      out.push({ text: p.text.slice(i - at, next - at), tone: p.tone, on });
      i = next;
    }
    at += p.text.length;
  }
  return out;
}

/** Where a line of `cols` columns breaks: [[from, to], …], after a space when one is near. A wide letter takes two. */
export function wrap(s, cols) {
  if (s.length * 2 <= cols || (s.length <= cols && !WIDE.test(s))) return [[0, s.length]];
  const out = [];
  let from = 0, used = 0, space = 0, i = 0;
  for (const c of s) {
    const w = WIDE.test(c) ? 2 : 1;
    if (used + w > cols && i > from) {
      const cut = space > from + (i - from) / 2 ? space : i;
      out.push([from, cut]);
      used = 0;
      for (const x of s.slice(cut, i)) used += WIDE.test(x) ? 2 : 1;
      from = cut;
    }
    used += w; i += c.length;
    if (c === " ") space = i;
  }
  out.push([from, s.length]);
  return out;
}

/**
 * What is drawn, a row each: {fold, from, to, n, s} for lines left out, {l, r, first} for a line, where l and r are
 * {row, from, to} or null (one under the other has only l). `stops` are the rows where a change begins. `open` has,
 * for a fold's key, how many of its lines show at its top and at its bottom.
 */
export function arrange(rows, { split = false, cols = 80, whole = false, open = new Map() } = {}) {
  const out = [], stops = [];
  const put = (a, b) => {
    const x = a && wrap(a.v, cols), y = split && b ? wrap(b.v, cols) : null;
    for (let i = 0; i < Math.max(x?.length ?? 0, y?.length ?? 0); i++) out.push({ l: x?.[i] ? { row: a, from: x[i][0], to: x[i][1] } : null, r: y?.[i] ? { row: b, from: y[i][0], to: y[i][1] } : null, first: i === 0 });
  };
  const plain = (r) => put(r, r);
  for (let i = 0; i < rows.length;) {
    const r = rows[i];
    if (r.t === "@") { if (i > 0 || r.b > 1) out.push({ fold: null, n: 0, s: r.s }); i++; continue; }
    if (r.t !== " ") {
      stops.push(out.length);
      let mid = i, end;
      while (rows[mid]?.t === "-") mid++;
      for (end = mid; rows[end]?.t === "+"; end++);
      if (split) for (let a = i, b = mid; a < mid || b < end;) {
        // A pair stands level; what has no partner fills the rows before it.
        const x = a < mid && !(rows[a].pair && b < end && rows[b].pair !== rows[a]), y = b < end && !(rows[b].pair && a < mid && rows[a].pair !== rows[b]);
        put(x ? rows[a++] : null, y ? rows[b++] : null);
      }
      else for (; i < end; i++) put(rows[i]);
      i = end;
      continue;
    }
    let end = i;
    while (rows[end]?.t === " ") end++;
    const key = r.a, o = open.get(key) ?? { top: 0, bottom: 0 };
    const from = i + (i > 0 ? AROUND : 0) + o.top, to = end - (end < rows.length ? AROUND : 0) - o.bottom;
    if (whole || to - from < 2) { for (; i < end; i++) plain(rows[i]); continue; }
    for (; i < from; i++) plain(rows[i]);
    // The function or section the next change is in, as git names it: the last line that starts at the margin.
    let name = "";
    for (let k = to - 1; k >= 0 && k > to - 3000 && end < rows.length; k--) if (rows[k].t !== "-" && /^[\p{L}_$#]/u.test(rows[k].s)) { name = rows[k].v; break; }
    out.push({ fold: key, n: to - from, s: name });
    for (i = to; i < end; i++) plain(rows[i]);
  }
  return { rows: out, stops };
}
