// A decision an agent makes: whether a loop goes round again, which way a process goes, whether all before it is good, or which
// of several tries is the best. What it is told, and how its answer is read off its screen. todo.js starts it and does what follows.
import { before, bodyOf, cardsOf, fates, gates, ideaOf, kindOf, labelOf, link, meta, notes, resultOf, ROUNDS, said } from "./todos.js";

const title = (c) => meta(c.text).plain, short = (c, n = 300) => { const x = notes(c).replace(/\s+/g, " "); return x.length > n ? `${x.slice(0, n)}…` : x; };
export function weigh(board, g) {
  const cards = cardsOf(board), all = new Map(cards.map((c) => [link(c).id, c])), fate = fates(board), body = bodyOf(board, g), home = cards.find((c) => gates(c).some((x) => x.id === g.id)), idea = home && (kindOf(board.lanes.find((l) => l.cards.includes(home))) === "idea" ? home : ideaOf(board, home)), round = g.round ?? 0;
  const here = (list) => list.filter((c) => c && !fate.left(c)), came = (list) => here(list).map((c) => `- ${title(c)}: ${resultOf(c) || "it didn't say what came of it"}`).join("\n");
  const tries = g.kind === "best" ? g.after.map((x) => all.get(x)) : [], first = here(tries)[0], led = new Set([...(g.kind === "best" ? (first ? before(board, first) : []) : g.after.map((x) => all.get(x)).filter(Boolean)), ...body.flatMap((c) => before(board, c))].filter((c) => !body.includes(c)));
  // What an answer sets going, with what it is to do.
  const behind = (n) => cards.filter((c) => link(c).in === `${g.id}:${n}`).map((c) => `\n   - ${title(c)}${short(c) ? `: ${short(c)}` : ""}`).join(""), way = (n) => `${n + 1}. ${labelOf(board, g, n)}${behind(n)}`;
  const copied = (c) => { const { copy } = link(c); return copy ? `its files: \`${copy.at}\`; all it changed: \`git diff ${copy.base} ${copy.branch}\`` : `its files are in this folder, look for \`try-${link(c).id}\``; };
  const [answers, how] = {
    best: () => [`# The tries\n\n${tries.map((c, n) => (c && !fate.left(c) ? `${n + 1}. ${copied(c)}\n   What its agent says: ${resultOf(c) || "nothing"}` : null)).filter(Boolean).join("\n")}\n\nEach was made apart from the others, for the same task:\n\n${first ? said(first) : ""}\n\nOnly the one you name is kept, and the work goes on from it.`,
      `- Measure all by the same things, in this order: what the question asks for, whether it does the whole task, whether it is right, then how simple it is and how well it fits what is there. Try each out in its own folder, in the same way.
- Longer, more files or a better report is no merit. When two are equally good, take the simpler one.
- One is taken even when none is perfect. Say in the reason what decided it, and what the next step still has to put right in it or should take over from another try, with its path.
- Ask only when none of them can be used.`],
    while: () => [`# The answers\n\n1. Yes, once more:${body.map((c) => `\n   - ${title(c)}${short(c) ? `: ${short(c)}` : ""}`).join("")}\n2. No, go on${behind(1)}\n\n# The rounds\n\nIt was done ${round} time${round === 1 ? "" : "s"}, of ${g.max ?? ROUNDS} at most. What came of the last round:\n${came(body)}${g.why ? `\n\nWhy it had to be done once more then:\n${g.why}` : ""}`,
      `- The measure is what is written: the question, what the person wants it decided by, the task and the papers they name. Say yes only when you can name the line that isn't met, prove it, and another round can put it right.
- What none of them speaks of is no yes, even when it is true: a rare case they leave open, another country's clock, taste, polish. When only such things are left, it is a no, and you name them in its reason. Otherwise it never ends.
- With a yes the reason is the order for the next round, and all its agents hear from you. Name each thing: where it is, what is wrong, what it has to be like, how to see that it is right. All of them at once, not one for each round.
- Look first whether what was asked for the last time is done. When the same thing is still wrong after it was tried, say what to do differently, or ask.`],
    and: () => ["# The answers\n\n1. It is good: what comes after it begins" + behind(0), "- It is good when what the question asks for holds, for each of them and for all of them together: do they fit each other, does one break the other?\n- When it isn't, ask: say what is missing, where, and which step has to put it right."],
    xor: () => [`# The answers, one of them\n\n${g.options.map((_, n) => way(n)).join("\n")}`, "- Take the one that fits what is there now and what the whole is for. An answer without steps means that nothing more is done for it: take it when the others wouldn't bring what the question asks for."],
    or: () => [`# The answers, one or more of them\n\n${g.options.map((_, n) => way(n)).join("\n")}`, "- Look at each for itself, and take all that are needed, but none only to be safe: each costs an agent's work."],
  }[g.kind]();
  return [
    "You decide one question in a process that other agents work on. What you say is carried out at once. You change nothing: no edits, no commits, no fixes. What you write down for a check goes into the system's folder for temporary files.",
    `# The question\n\n${g.question}${g.say ? `\n\nThe person wants it decided by this, before anything else:\n${g.say}` : ""}`,
    idea && `# What the whole is for\n\n${title(idea)}${notes(idea) ? `\n${notes(idea)}` : ""}`,
    led.size > 0 && came([...led]) && `# What was done before it\n\n${came([...led])}`,
    answers,
    `# How to decide

- What agents say about their work is a claim. See for yourself: read the files, run the tests, start the program, look at the picture, take frames out of the video and look at them. As much as the question needs, and no more.
- List, search and read files, pictures too, with your own tools for that, not with shell commands: a command may wait for somebody's leave, and nobody is there. Run one only for what reading can't show, and when it isn't allowed, decide by what you can read and say what you couldn't try.
${how}
- Ask the person only for what you can't find out and can't settle by what the whole is for: a wish nobody wrote down, money, access, a risk that is theirs. Not because it is close.`,
    `# The end

Say in a few lines, in the language the question or the task is written in, what you looked at and what you saw. Then end with exactly one line of these, without square brackets inside it:
[[decide <number>: <why>]]${g.kind === "or" ? "\nor with several numbers and commas between them" : ""}
[[decide ask: <what the person has to decide, and what you would do>]]`,
  ].filter(Boolean).join("\n\n");
}

/** What it says, the latest on its screen: {take: [0, …], text} or {ask: true, text}, or null while it hasn't. */
export function decisionIn(screen) {
  const flat = String(screen ?? "").split(/\r?\n/).map((l) => l.trim()).join(" ");
  const m = [...flat.matchAll(/\[\[\s*decide\s+(ask|\d+(?:\s*,\s*\d+)*)\s*:\s*((?:(?!\[\[|\]\]).)+?)\s*\]\]/gi)].filter((x) => !x[2].startsWith("<")).at(-1);
  if (!m) return null;
  const text = m[2].replace(/\s+/g, " ");
  return /^ask$/i.test(m[1]) ? { ask: true, text } : { take: [...new Set(m[1].split(",").map((x) => Number(x) - 1))], text };
}
