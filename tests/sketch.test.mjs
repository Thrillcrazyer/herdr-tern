// What an agent drew with characters, found in a message and read into lines, dots and words.
import test from "node:test";
import assert from "node:assert/strict";
import { sketch } from "../mods/tern/sketch.js";
import { parse } from "../mods/tern/tex.js";

const TIME = `TIME MACHINE

 ● 14:32  로그인 UI 구현
 │        5 files  +321 -42
 │
 ◉ Now

 [ Compare ] [ Restore ] [ Branch ]`;
const FLOW = `14:30
 ●──── Claude
 │     로그인 시스템 설계
 │     ✓ Completed · 2m 13s
 │
 ├──●─ Codex
 │  │  API 구현 중
 │  │  ▸ Editing auth.ts
 │  ├──● Antigravity
 │  │  │ 코드 리뷰 중
 ●  │  │ Claude
    │  │ ⚠ Needs approval
    ◉  ◉`;
const words = (s) => s.runs.map((r) => r.parts.map((p) => p.text).join(""));

test("a timeline: one line from dot to dot, its words, counts and buttons", () => {
  const s = sketch(TIME);
  assert.deepEqual(s.lines, [{ way: "down", at: 1, from: 2.5, to: 5.5, ink: 0 }]);
  assert.deepEqual(s.dots.map((d) => [d.x, d.y, d.look, d.ink]), [[1, 2, "full", 0], [1, 5, "now", 0]]);
  assert.deepEqual(words(s), ["TIME MACHINE", "14:32", "로그인 UI 구현", "5 files", "+321 -42", "Now", "Compare", "Restore", "Branch"]);
  assert.deepEqual(s.runs.find((r) => r.x === 19).parts.map((p) => p.tone), ["good", null, "bad"]);
  assert.deepEqual(s.runs.filter((r) => r.button).map((r) => [r.x, r.w]), [[1, 11], [13, 11], [25, 10]]);
  assert.equal(s.tight, false);
});

test("branches: each lane has its color, and a line across that of the dot it leads to", () => {
  const s = sketch(FLOW), across = s.lines.filter((l) => l.way === "across"), down = s.lines.filter((l) => l.way === "down");
  assert.deepEqual(down.map((l) => [l.at, l.from, l.to, l.ink]).sort((a, b) => a[0] - b[0]), [[1, 1.5, 10.5, 0], [4, 5.5, 12.5, 1], [7, 8.5, 12.5, 2]]);
  assert.deepEqual(across.map((l) => [l.at, l.from, l.to, l.ink]), [[1, 1.5, 6, 0], [5, 2, 6, 1], [8, 5, 7.5, 2]]); assert.deepEqual(s.corners.map((c) => [c.x, c.y, c.ink, c.off]), [[1, 5, 1, true], [4, 8, 2, true]]);
  assert.ok(words(s).includes("▸ Editing auth.ts")); assert.equal(s.runs.find((r) => r.parts[0].tone === "bad").parts[0].text, "⚠ Needs approval");
});

test("boxes with arrows, and a tree", () => {
  const s = sketch("┌─────┐    ┌───┐\n│ 한글 │───▶│ b │\n└──┬──┘    └───┘\n   ▼\n   c".replace("한글 ", "한글"));
  assert.equal(s.corners.length, 8); assert.deepEqual(s.heads.map((h) => h.way), ["R", "D"]); assert.equal(s.tight, true); assert.deepEqual(words(s), ["한글", "b", "c"]);
  const tree = sketch("src\n├── a.js   # one\n└── b.js"); assert.deepEqual(words(tree), ["src", "a.js", "# one", "b.js"]); assert.equal(tree.rails, false); assert.equal(tree.corners.length, 1);
});

test("what isn't a drawing stays code", () => {
  for (const s of ["const a = 1;\nconst b = 2;", "// ──── part\nx()", "● one\n● two", "│", ""]) assert.equal(sketch(s), null, s);
});

test("in a message only a finished block of plain text is drawn", () => {
  const kinds = (s) => parse(s).map((b) => Object.keys(b)[0]);
  assert.deepEqual(kinds(`Look:\n\n\`\`\`\n${TIME}\n\`\`\`\n\nDone`), ["md", "sketch", "md"]); assert.deepEqual(kinds(`\`\`\`text\n${FLOW}\n\`\`\``), ["sketch"]);
  assert.deepEqual(kinds(`\`\`\`js\n${TIME}\n\`\`\``), ["md"]); assert.deepEqual(kinds(`\`\`\`\n${TIME}`), ["md"]);
});

const PANEL = `┌─────────────────────────────────┐
│ Claude Code       [CLI] [Chat]  │
├─────────────────────────────────┤
│                                 │
│  기존 대화 맥락 유지             │
│                                 │
└─────────────────────────────────┘`;
const upright = (s) => { assert.equal(s.boxes.length, 1); const b = s.boxes[0]; assert.deepEqual(s.lines.filter((l) => l.way === "down").map((l) => l.at).filter((x) => x !== b.x && x !== b.x + b.w), []); return b; };

test("a box whose Korean lines push its side out is put straight", () => {
  const s = sketch(PANEL); assert.deepEqual(upright(s), { x: 0, y: 0, w: 34, h: 6 });
  assert.deepEqual(words(s), ["Claude Code", "CLI", "Chat", "기존 대화 맥락 유지"]); assert.equal(s.runs.filter((r) => r.button).length, 2); assert.equal(s.code, PANEL);
  // Counted as one cell each there is no room: the box gets wider, and what stands beside it moves along.
  const tight = sketch("┌──────────┐\n│ 기존대화맥락유지 │\n│ ok       │\n└──────────┘"), b = upright(tight); assert.equal(b.w, 19); assert.deepEqual(words(tight), ["기존대화맥락유지", "ok"]);
  const two = sketch("┌──────┐  ┌───┐\n│ 한글   │─▶│ b │\n└──────┘  └───┘"); assert.equal(two.boxes.length, 2); assert.deepEqual(words(two), ["한글", "b"]);
  assert.equal(sketch("┌────┐\n│ ab │\n└───┘").boxes.length, 1); // a bottom that is too short
});

test("a box is found without a code block, and every table is read", () => {
  const kinds = (s) => parse(s).map((b) => Object.keys(b)[0]);
  assert.deepEqual(kinds(`이런거\n${PANEL}\n\n다듬어줘`), ["md", "sketch", "md"]); assert.deepEqual(kinds(PANEL.split("\n").slice(0, 3).join("\n")), ["md"]);
  const [t] = parse("| a | b |\n|---|--:|\n| **x** | 1 |\n| y |"); assert.deepEqual(t.raw, [["a", "b"], ["**x**", "1"], ["y", ""]]); assert.deepEqual(t.sides, [null, "right"]);
  assert.deepEqual(kinds("```\n| a | b |\n|---|---|\n```"), ["md"]);
});

const RACE = `🏁 Race Agents

  🟠 Claude Code       92점  🏆
  🟢 Codex             87점
  🔵 Antigravity       81점

  Judge ─ Claude Code

  코드 품질       █████████░  92
  유지보수성      ████████░░  85
  요구사항 충족   ██████████ 100
  테스트 통과     ██████████ 100

  [Compare] [View Diff] [Merge Winner]`;

test("a board of scores: colors, bars, numbers, and who won", () => {
  const s = sketch(RACE);
  assert.deepEqual(s.marks.map((m) => [m.y, m.hue]), [[2, "orange"], [3, "jasmine"], [4, "blue"]]); assert.deepEqual(s.wins, [2]);
  assert.deepEqual(s.bars.map((b) => [b.y, b.w, b.value]), [[8, 10, 0.92], [9, 10, 0.85], [10, 10, 1], [11, 10, 1]]);
  assert.deepEqual(words(s), ["🏁 Race Agents", "Claude Code", "92점", "🏆", "Codex", "87점", "Antigravity", "81점", "Judge", "Claude Code", "코드 품질", "92", "유지보수성", "85", "요구사항 충족", "100", "테스트 통과", "100", "Compare", "View Diff", "Merge Winner"]);
  assert.equal(new Set(s.runs.filter((r) => r.y >= 8 && r.parts[0].tone === "number").map((r) => r.x + r.w)).size, 1); // their right ends stand under each other
  assert.equal(s.runs[0].kind, "title"); assert.equal(s.runs.filter((r) => r.button).length, 3);
});

test("a bar alone, one its number doesn't fit, and letters made of blocks", () => {
  assert.equal(sketch("Build ██████░░░░ 60%").bars[0].value, 0.6); assert.equal(sketch("Files █████░░░░░ 12").bars[0].value, 0.5);
  assert.equal(sketch("███╗   ██╗\n████╗  ██║\n╚═╝    ╚═╝"), null); assert.equal(sketch("████ ████ ████ ████\n████ ████ ████ ████"), null); assert.equal(sketch("🟢 one"), null);
  const kinds = (s) => parse(s).map((b) => Object.keys(b)[0]);
  assert.deepEqual(kinds(`\`\`\`\n${RACE}\n\`\`\``), ["sketch"]); assert.deepEqual(kinds("점수\nA ████████░░ 80\nB ██████░░░░ 60\n\n끝"), ["md", "sketch", "md"]);
  assert.deepEqual(kinds("- **a** ████░░ 1\n\n🟢 fine"), ["md"]);
});
