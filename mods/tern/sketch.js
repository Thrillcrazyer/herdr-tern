// Finds what an agent drew with characters (a timeline, branches, a tree, boxes, a board of scores with bars) in a code block. Nothing here touches the app.
//   sketch(code) -> {w, h, lines, corners, dots, heads, boxes, bars, marks, wins, runs, rails, tight, code} in cells, or null when it isn't a drawing
// Every character keeps its cell, so nothing of the drawing is lost or guessed; sketchview.js draws it.

const ARMS = {};
for (const [arms, chars] of Object.entries({
  LR: "─━═╌╍┄┅┈┉", UD: "│┃║╎╏┆┇┊┋", RD: "┌┍┎┏╭╒╓╔", LD: "┐┑┒┓╮╕╖╗", RU: "└┕┖┗╰╘╙╚", LU: "┘┙┚┛╯╛╜╝",
  RUD: "├┝┞┟┠┡┢┣╞╟╠", LUD: "┤┥┦┧┨┩┪┫╡╢╣", LRD: "┬┭┮┯┰┱┲┳╤╥╦", LRU: "┴┵┶┷┸┹┺┻╧╨╩", LRUD: "┼┽┾┿╀╁╂╃╄╅╆╇╈╉╊╋╪╫╬", L: "╴╸", U: "╵╹", R: "╶╺", D: "╷╻",
})) for (const c of chars) ARMS[c] = arms;
const DOTS = { "●": "full", "⬤": "full", "◆": "full", "○": "open", "◯": "open", "◇": "open", "◉": "now", "◎": "now", "⦿": "now" };
const HEADS = { "▼": "D", "▾": "D", "↓": "D", "▲": "U", "▴": "U", "↑": "U", "▶": "R", "►": "R", "▸": "R", "→": "R", "◀": "L", "◄": "L", "◂": "L", "←": "L" };
const STEP = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] }, BACK = { L: "R", R: "L", U: "D", D: "U" };
const WIDE = /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u26aa\u26ab\u2705\u274c\u2b50\u{1f300}-\u{1faff}]/u, NONE = /[\u0300-\u036f\u200b-\u200d\ufe0e\ufe0f]/;

// How full a bar is where one of these stands, and the colors of round emoji (palette.js).
const FULL = { "█": 1, "▓": 1, "▰": 1, "■": 1, "▉": 0.875, "▊": 0.75, "▋": 0.625, "▌": 0.5, "▍": 0.375, "▎": 0.25, "▏": 0.125, "▒": 0, "░": 0, "▱": 0, "□": 0 };
const MARKS = { "🔴": "coral", "🟠": "orange", "🟡": "sun", "🟢": "jasmine", "🔵": "blue", "🟣": "grape", "🟤": "brown", "⚫": "plain", "⚪": "plain" };
const ART = /[▀▄]|█[╗╝║╔╚]/; // large letters made of blocks

/** Whether a text may have a drawing at all: a line that goes down, a bar, or round emoji. */
export const DRAWN = /[│┃║├┣╠╞╟└┗╚╰┌┏╔╭┆┇┊┋╎╏█▓░▒▰▱■□🔴🟠🟡🟢🔵🟣🟤⚫⚪]/u;
/** A line with a bar in it, and nothing that markdown would draw. */
export const BAR = /^\s*[^\s|#>*+`-][^*`]*[█▓▒░▰▱■□]{4}[^*`]*$/;
/** The languages a drawing's code block is given. */
export const PLAIN = /^(|text|txt|plain|plaintext|ascii|diagram|tree|timeline)$/i;

/** The words of a run, with what they say by their look. */
function partsOf(text) {
  if (/^\d{1,2}:\d\d(:\d\d)?$/.test(text)) return [{ text, tone: "time" }];
  if (/^[⚠✗✘✕✖❌]/.test(text)) return [{ text, tone: "bad" }];
  if (/^(#|\/\/|←|<-)\s/.test(text)) return [{ text, tone: "note" }];
  const good = /^([✓✔✅]\ufe0f?)(.*)$/.exec(text);
  if (good) return [{ text: good[1], tone: "good" }, ...(good[2] ? [{ text: good[2], tone: null }] : [])];
  if (/^\d[\d,.]*\s?(%|점|pts?|\/\s?\d+)?$/.test(text)) return [{ text, tone: "number" }];
  if (/^\+\d[\d,]*$/.test(text)) return [{ text, tone: "good" }];
  const count = /^(.*?)(\+\d[\d,]*)(\s+)([-−]\d[\d,]*)(.*)$/.exec(text);
  if (count) return [[count[1], null], [count[2], "good"], [count[3], null], [count[4], "bad"], [count[5], null]].filter(([s]) => s).map(([s, tone]) => ({ text: s, tone }));
  return [{ text, tone: null }];
}

const armed = (c, arms) => { const a = ARMS[c?.c]; return Boolean(a) && [...arms].every((d) => a.includes(d)); };

/**
 * Puts the right side of a box where its top ends. Agents count a Korean or Chinese letter as one cell, or
 * nearly so, and the side of that line stands off. A box too narrow for its words gets wider.
 */
function straighten(grid) {
  for (let y = 0; y < grid.length; y++) for (const [x0, corner] of [...grid[y]]) {
    if (ARMS[corner.c] !== "RD" || grid[y].get(x0) !== corner) continue;
    let x1 = x0 + 1;
    while (armed(grid[y].get(x1), "LR")) x1++;
    if (ARMS[grid[y].get(x1)?.c] !== "LD") continue;
    const sides = []; // of each row of the box: its right side, and how far left that can go
    let whole = false;
    for (let n = y + 1; n < grid.length && !whole && armed(grid[n].get(x0), "U"); n++) {
      whole = ARMS[grid[n].get(x0).c] === "RU";
      const above = n === y + 1 ? null : grid[n - 1], can = [...grid[n].values()].filter((c) => c.x > x0 && armed(c, whole ? "LU" : "U") && Math.abs(c.x - x1) <= 16);
      const side = can.find((c) => c.x === x1) ?? can.filter((c) => !armed(above?.get(c.x), "D") || sides.at(-1)?.side.x === c.x).sort((a, b) => Math.abs(a.x - x1) - Math.abs(b.x - x1))[0];
      if (!side) { whole = false; break; }
      const row = [...grid[n].values()].filter((c) => c.x < side.x), across = armed(row.at(-1), "LR");
      let k = row.length;
      while (k > 0 && (across ? armed(row[k - 1], "LR") && ARMS[row[k - 1].c] === "LR" : row[k - 1].c === " ")) k--;
      const end = row[k - 1] ? row[k - 1].x + row[k - 1].wide : 0;
      sides.push({ n, side, end, across, least: end + (across || k === row.length ? 0 : 1) });
    }
    if (!whole || sides.every((s) => s.side.x === x1)) continue;
    const more = Math.max(0, ...sides.filter((s) => s.side.x !== x1).map((s) => s.least - x1)), to = x1 + more;
    const set = (n, cells) => { grid[n] = new Map(cells.sort((a, b) => a.x - b.x).map((c) => [c.x, c])); }, fill = (from, till, c) => Array.from({ length: Math.max(0, till - from) }, (_, i) => ({ x: from + i, c, wide: 1 }));
    const rows = new Map(sides.map((s) => [s.n, s]));
    for (let n = 0; n < grid.length; n++) {
      const cells = [...grid[n].values()], s = rows.get(n);
      if (s) {
        const next = cells.find((c) => c.x > s.side.x && armed(c, "U")), by = next && armed(grid[n - 1].get(next.x + more), "D") ? more : to - s.side.x;
        const rest = cells.filter((c) => c.x > s.side.x); s.side.x = to;
        for (const c of rest) c.x += by;
        set(n, [...cells.filter((c) => c.x < s.end && !rest.includes(c) && c !== s.side), ...fill(s.end, to, s.across ? "─" : " "), s.side, ...rest.filter((c) => c.x > to)]);
      } else if (more) {
        const at = cells.findIndex((c, i) => c.x >= x1 && (!i || cells[i - 1].c === " " || ARMS[cells[i - 1].c]));
        if (at < 0) continue;
        const line = armed(cells[at - 1], "R") && armed(cells[at], "L"), from = cells[at].x;
        for (const c of cells.slice(at)) c.x += more;
        set(n, [...cells, ...fill(from, from + more, line ? "─" : " ")]);
      }
    }
  }
}

export function sketch(code) {
  let rows = code.replace(/\r/g, "").replaceAll("\t", "    ").split("\n").map((l) => l.trimEnd());
  while (rows.length && !rows[0]) rows.shift();
  while (rows.length && !rows.at(-1)) rows.pop();
  if (!rows.length || rows.length > 200 || ART.test(code) || code.length > 10_000 || !DRAWN.test(code)) return null;
  const indent = Math.min(...rows.filter(Boolean).map((l) => /^ */.exec(l)[0].length));
  let w = 0;
  const grid = rows.map((l) => {
    const cells = new Map();
    let x = 0, last = null;
    for (const c of l.slice(indent)) {
      if (last && NONE.test(c)) { last.c += c; continue; }
      cells.set(x, last = { x, c, wide: WIDE.test(c) ? 2 : 1 });
      x += last.wide;
    }
    w = Math.max(w, x);
    return cells;
  });
  if (w > 240) return null;
  straighten(grid);
  w = Math.max(...grid.map((cells) => { const c = [...cells.values()].at(-1); return c ? c.x + c.wide : 0; }));
  const at = (x, y) => grid[y]?.get(x), next = (c, y, d) => at(c.x + STEP[d][0], y + STEP[d][1]);

  // What is a line, a dot or an arrow's head, and which ways each goes on.
  let drawn = 0, down = 0;
  grid.forEach((cells) => {
    let any = false, clear = true; // only lines and dots so far in this row, or since the last line
    for (const c of cells.values()) {
      if (ARMS[c.c]) { c.arms = ARMS[c.c]; any = clear = true; if (/[UD]/.test(c.arms)) down++; }
      else if (DOTS[c.c] && clear) { const after = cells.get(c.x + 1); if (!after || after.c === " " || ARMS[after.c]) { c.dot = DOTS[c.c]; any = true; } else clear = false; }
      else if (c.c !== " ") clear = false;
    }
    if (any) drawn++;
  });
  // Bars, and round emoji before words.
  const bars = [], marks = [], wins = [];
  let crowded = false;
  grid.forEach((cells, y) => {
    let own = [], count = 0, bare = true;
    const end = () => {
      if (own.length >= 4) {
        for (const c of own) c.bar = true;
        const x = own[0].x, value = own.reduce((n, c) => n + FULL[c.c], 0) / own.length, after = /^\s*(\d+(?:\.\d+)?)\s*(?:%|점)?(?:\s|$|[│┃║|])/.exec([...cells.values()].filter((c) => c.x >= x + own.length).map((c) => c.c).join("")), said = after ? after[1] / 100 : null;
        // The number beside it is finer than ten blocks, when both say the same.
        bars.push({ x, y, w: own.length, value: said != null && said <= 1 && Math.abs(said - value) <= 0.6 / own.length + 1e-9 ? said : value }); count++;
      }
      own = [];
    };
    for (const c of cells.values()) {
      if (c.c in FULL) own.push(c); else end();
      if (bare && MARKS[c.c] && cells.get(c.x + 2)?.c === " ") { c.mark = MARKS[c.c]; marks.push({ x: c.x, y, hue: c.mark }); }
      if (c.c !== " " && !c.arms && !c.mark) bare = false;
      if (c.c === "🏆" || c.c === "🥇") wins.push(y);
    }
    end();
    if (count > 2) crowded = true;
  });
  const board = !crowded && (bars.length > 0 || marks.length > 1);
  if (crowded || (!board && (drawn < 2 || !down))) return null;
  grid.forEach((cells, y) => {
    const meets = (c, d) => { const n = next(c, y, d); return Boolean(n?.arms && !n.dot && !n.head && n.arms.includes(BACK[d])); };
    for (const c of cells.values()) {
      if (c.dot) c.arms = [..."LRUD"].filter((d) => meets(c, d)).join("");
      else if (HEADS[c.c] && meets(c, BACK[HEADS[c.c]])) { c.head = HEADS[c.c]; c.arms = BACK[c.head]; }
    }
  });

  // A column with a dot on a line is a lane, with a color of its own. A line across has that of the dot it leads to, else of where it comes from.
  const all = grid.flatMap((cells, y) => [...cells.values()].filter((c) => c.arms != null).map((c) => ({ c, y })));
  const lanes = [...new Set(all.filter(({ c }) => c.dot && c.arms).map(({ c }) => c.x))].sort((a, b) => a - b), lane = (x) => { const n = lanes.indexOf(x); return n < 0 ? null : n; };
  const along = (c, y, d) => {
    for (let n = c; n; ) {
      if (n !== c && (n.dot || /[UD]/.test(n.arms))) return n.dot ? { dot: lane(n.x) } : { from: lane(n.x) };
      if (n !== c && !n.arms.includes(d)) return {};
      const to = next(n, y, d); n = to?.arms?.includes(BACK[d]) ? to : null;
    }
    return {};
  };
  const inkOf = (c, y, d) => {
    if (d === "U" || d === "D") return lane(c.x);
    const r = c.dot && d === "L" ? { dot: lane(c.x) } : along(c, y, "R"), l = c.dot && d === "R" ? { dot: lane(c.x) } : along(c, y, "L"), own = /[UD]/.test(c.arms) ? lane(c.x) : null;
    return (d === "R" || !own ? r.dot : null) ?? l.dot ?? own ?? l.from ?? r.from ?? null;
  };

  // Halves of cells that touch become one line; a corner is drawn round, on its own.
  const lines = [], corners = [], halves = { across: new Map(), down: new Map() };
  const put = (way, key, n, ink) => { const m = halves[way]; if (!m.has(key)) m.set(key, []); m.get(key).push([n, ink]); };
  for (const { c, y } of all) {
    if (!c.dot && !c.head && /^[LR][UD]$/.test(c.arms)) { corners.push({ x: c.x, y, side: c.arms[0], way: c.arms[1], ink: lane(c.x) ?? inkOf(c, y, c.arms[0]) }); continue; }
    // Where a lane leaves another it bends out of it, as on a map of lines.
    const off = !c.dot && !c.head && lane(c.x) != null && c.arms === "RUD" ? along(c, y, "R").dot : null;
    if (off != null) corners.push({ x: c.x, y, side: "R", way: "U", ink: off, off: true });
    for (const d of c.arms) { if (d === "R" && off != null) continue; const ink = inkOf(c, y, d); if (d === "L" || d === "R") put("across", y, 2 * c.x + (d === "R" ? 1 : 0), ink); else put("down", c.x, 2 * y + (d === "D" ? 1 : 0), ink); }
  }
  for (const [way, m] of Object.entries(halves)) for (const [key, list] of m) {
    let l = null;
    for (const [n, ink] of list.sort((a, b) => a[0] - b[0])) {
      if (l && l.to === n / 2 && l.ink === ink) l.to = (n + 1) / 2;
      else lines.push(l = { way, at: key, from: n / 2, to: (n + 1) / 2, ink });
    }
  }

  // Closed boxes: their four sides are followed from the corner at the top left.
  const boxes = [], goes = (x, y, arms) => { const c = at(x, y); return Boolean(c?.arms && !c.dot && [...arms].every((a) => c.arms.includes(a))); };
  for (const { c, y } of all) {
    if (c.dot || c.arms !== "RD") continue;
    let r = c.x + 1, b = y + 1;
    while (goes(r, y, "LR")) r++;
    while (goes(c.x, b, "UD")) b++;
    if (!goes(r, y, "LD") || !goes(c.x, b, "RU")) continue;
    let whole = goes(r, b, "LU");
    for (let x = c.x + 1; whole && x < r; x++) whole = goes(x, b, "LR");
    for (let n = y + 1; whole && n < b; n++) whole = goes(r, n, "UD");
    if (whole) boxes.push({ x: c.x, y, w: r - c.x, h: b - y });
  }

  // The rest is words: two spaces or a line end a run.
  const runs = [], rails = lanes.length > 0;
  let tight = false;
  grid.forEach((cells, y) => {
    const row = [...cells.values()], head = row.some((c) => c.dot), bare = !row.some((c) => c.arms != null), gauge = row.find((c) => c.bar)?.x ?? null, kind = !rails && !board ? "body" : y === 0 && bare && !row.some((c) => c.bar || c.mark) ? "title" : !rails ? (row.some((c) => c.mark) ? "head" : "body") : head ? "head" : "sub";
    let run = null, space = 0;
    const end = () => {
      if (!run) return;
      let from = 0;
      const add = (text, x, button = false) => { const s = text.trim(); if (s) runs.push({ x: x + widthOf(text.slice(0, text.indexOf(s))), y, w: widthOf(s), kind: gauge != null && x < gauge ? "sub" : kind, button, parts: button ? [{ text: s.slice(1, -1).trim(), tone: null }] : partsOf(s) }); };
      for (const m of run.text.matchAll(/(?<!\S)\[ ?[^\s[\]][^[\]]{0,28}[^\s[\]] ?\](?!\S)/g)) { add(run.text.slice(from, m.index), run.x + widthOf(run.text.slice(0, from))); add(m[0], run.x + widthOf(run.text.slice(0, m.index)), true); from = m.index + m[0].length; }
      add(run.text.slice(from), run.x + widthOf(run.text.slice(0, from)));
      run = null;
    };
    for (const c of row) {
      if (c.arms != null) { if (run && down) tight = true; end(); space = 0; continue; }
      if (c.bar || c.mark) { end(); space = 0; continue; }
      if (c.c === " ") { space++; continue; }
      if (space > 1) end();
      if (run) run.text += " ".repeat(space) + c.c; else run = { x: c.x, text: c.c };
      space = 0;
    }
    end();
  });
  // Words that were put in the middle of their box stay there, whatever their font: all of a box, or none.
  const inside = new Map();
  for (const r of runs) {
    const own = boxes.filter((b) => r.y > b.y && r.y < b.y + b.h && r.x > b.x && r.x < b.x + b.w).sort((a, b) => a.w * a.h - b.w * b.h)[0];
    if (own) { if (!inside.has(own)) inside.set(own, []); inside.get(own).push(r); }
  }
  for (const [b, list] of inside) if (new Set(list.map((r) => r.y)).size === list.length && list.every((r) => Math.abs(r.x - b.x - 1 - (b.x + b.w - r.x - r.w)) <= 2)) for (const r of list) r.mid = { x: b.x, w: b.w };
  return {
    w, h: rows.length, lines, corners, boxes, bars, marks, wins: marks.length ? wins : [], runs, rails, tight, code: rows.map((l) => l.slice(indent)).join("\n"),
    dots: all.filter(({ c }) => c.dot).map(({ c, y }) => ({ x: c.x, y, look: c.dot, ink: lane(c.x) })),
    heads: all.filter(({ c }) => c.head).map(({ c, y }) => ({ x: c.x, y, way: c.head, ink: inkOf(c, y, BACK[c.head]) })),
  };
}

/** How many cells a text takes. */
export function widthOf(s) { let n = 0; for (const c of s) n += NONE.test(c) ? 0 : WIDE.test(c) ? 2 : 1; return n; }
