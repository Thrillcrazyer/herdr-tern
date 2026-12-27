// The review of a to-do by an agent that didn't do it: what it is told, and how its verdict is read off its screen. It looks
// at the work as a part of the whole process, and at the code from several sides. todo.js starts it and does what follows.
import { before, cardsOf, fates, ideaOf, kindOf, link, meta, notes, partsOf, resultOf, reviewOf, said } from "./todos.js";

/** How often its findings go back to the to-do's agent before the person is asked. */
export const ROUNDS = 2;

export function examine(board, card) {
  const idea = ideaOf(board, card), fate = fates(board), { copy } = link(card), kinds = new Map(board.lanes.flatMap((l) => l.cards.map((c) => [c, kindOf(l)]))), parts = idea ? partsOf(board, idea).filter((c) => !fate.left(c)) : [card, ...before(board, card)], had = reviewOf(card), given = cardsOf(board).filter((c) => link(c).part && link(c).by === link(card).id);
  const step = (c) => `- ${meta(c.text).plain}${link(c).id ? ` (@${link(c).id})` : ""} [${c === card ? "the one to review" : { todo: "to do", doing: "under way", review: "in review", done: "done" }[kinds.get(c)] ?? "?"}]${link(c).me ? " (the person does it)" : ""}${link(c).after.length ? `, after ${link(c).after.map((x) => cardsOf(board).find((y) => link(y).id === x)).filter(Boolean).map((y) => meta(y.text).plain).join(", ")}` : ""}${c !== card && resultOf(c) ? `\n  What came of it: ${resultOf(c).slice(0, 500)}` : ""}`;
  return [
    `You review the work of another agent. You didn't write it: find out whether it is right, for itself and for the whole it is a part of. Change nothing: no edits, no commits, no fixes. What you need to write down for a check goes into the system's folder for temporary files.`,
    `# The task it had\n\n${said(card)}`,
    `# What it says it did\n\n${resultOf(card) || "Nothing."}`,
    idea && `# The whole\n\n${meta(idea.text).plain}${notes(idea) ? `\n${notes(idea)}` : ""}`,
    given.length && `# Given away\n\nThese parts of the task other agents do or did, each reviewed for itself. That they are missing here is no problem; that they fit together is part of your review:\n${given.map((c) => `- ${meta(c.text).plain}${notes(c) ? `: ${notes(c).replace(/\s+/g, " ").slice(0, 300)}` : ""}`).join("\n")}`,
    parts.length > 1 && `# The process\n\n${parts.map(step).join("\n")}`,
    `# Where the work is\n\n${copy ? `In this folder, a copy of the code of its own. All it changed: \`git diff ${copy.base}\`, and new files in \`git status\`.` : "In this folder. `git status` and `git diff` show what isn't committed, `git log` what is; changes of other steps can be among them, so go by the task and by what the agent says it did."} It may not be code at all: then look at what was made, by the same measure.`,
    had && `# The review before\n\n${had}\n\nSee whether that was put right, then look at the whole again.`,
    `# How

First read the task, the diff and the code around it. Then look from each of these sides. If you can start helpers of your own, give them a side each, side by side, and check what they say yourself:

1. The process: does it do what the idea and the decisions want, all of the task and no more? Does it fit what the steps before made, and can the steps after build on it?
2. Correctness: wrong results, edge cases, errors that are swallowed, things that happen at the same time.
3. What was there: callers, saved data and behavior that it breaks.
4. Safety: secrets, input nobody checks, data that can be lost.
5. Proof: run the tests and checks that are there. Is what is new tested, and does the test really test it?
6. Clarity: is something needlessly complicated, or there already in the project?

Prove each problem before you name it, by the code or by running it. Taste, wording and wishes are none.`,
    `# The end

Say in a few lines, in the language the task is written in, what you looked at and what you found. Then end with exactly one line of these, without square brackets inside it:
[[review ok: <why it is good, and what nobody has checked>]]
[[review fix: <each problem, with its file and what has to be different>]] when its agent has to put something right
[[review ask: <what the person has to decide>]] when only the person can say how it should be
If a step after it has to know something, put before that: [[note <@id>: <what its agent has to know>]]`,
  ].filter(Boolean).join("\n\n");
}

/** What the reviewer says, the latest on its screen: {is: ok | fix | ask, text}, or null while it hasn't. */
export function verdictIn(screen) {
  const flat = String(screen ?? "").split(/\r?\n/).map((l) => l.trim()).join(" ");
  return [...flat.matchAll(/\[\[\s*review\s+(ok|fix|ask)\s*:\s*((?:(?!\[\[|\]\]).)+?)\s*\]\]/gi)].map((m) => ({ is: m[1].toLowerCase(), text: m[2].replace(/\s+/g, " ") })).filter((x) => !x.text.startsWith("<")).at(-1) ?? null;
}
