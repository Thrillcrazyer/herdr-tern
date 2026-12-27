// An idea of the to-do board becomes to-dos in a chat: what the agent is told, and how its answer is read.
// The answer comes as text, not as a file, so it is the same for an agent on another computer.

import { plain } from "./manage.mjs";

const ASK = "Interview me about the idea below";
/** The first message of the chat. `board`: the other cards, {id, title, stage, idea, after,
 *  notes, own}, to see what the idea has to do with them; `own`: those of the process it is, or is added to. `into`: that process. `there`: where the code is when the chat can't run beside it. */
export function interview({ idea, notes = "", board = [], into = null, there = null }) {
  const own = board.filter((c) => c.own), others = board.filter((c) => !c.own), row = (c) => `- \`@${c.id}\` [${c.stage}] ${c.title}${c.me ? " (I do this one myself)" : ""}${c.idea && !c.own ? ` (of the idea: ${c.idea})` : ""}${c.choice ? ` (only if: ${c.choice})` : ""}${c.after?.length ? ` (after ${c.after.map((x) => `@${x}`).join(", ")})` : ""}${c.notes ? `\n  ${c.notes}` : ""}`;
  return `${ASK} until it is clear, the way a "grill me" session does. Then turn it into to-dos.

# The idea

${idea}${notes ? `\n\n${notes}` : ""}
${own.length ? `\n## The process it belongs to${into ? `: ${into}` : ""}\n\nThese are its cards already. Don't repeat them; fit the new to-dos in where they belong: after, before or beside them, or as another option.\n\n${own.map(row).join("\n")}\n` : ""}${others.length ? `\n## What else is on the board\n\n${others.map(row).join("\n")}\n` : ""}
# How

- Talk in the language the idea is written in. Don't change any file in this chat: it is for planning only.
- Look first: read what this is about in the folder${there ? ` (it is ${there.folder ?? "the home folder"} on the machine \`${there.machine}\`; read it with \`hc exec --on ${there.machine} -- <command>\`)` : ""}. Use your tools for reading files rather than shell commands, which need my approval. Never ask me for a fact you can find yourself.
- Ask with your question tool that shows choices (AskUserQuestion, request_user_input, ask_question), not in prose. Give each question 2 to 4 choices, the one you recommend first.
- Think of it as a tree: each decision opens the ones that hang on it. Ask in rounds; a question that depends on an open one waits for the next round. Push on weak points: edge cases, failure, what could be left out. Stop when nothing that matters is open; a small idea may need one round.
${board.length ? `- Look at what the idea has to do with each card on the board: is it there already, in whole or in part; does it change the same files or decisions as something in Todo, Doing or Review; does it need something that isn't done yet, or does something in Todo need it first? Check it in the files, don't guess from titles. Before the other questions, tell me in a short list what you found (card, how it is related, why), or that nothing is. Where it matters, make it a question with choices: wait for that card, go side by side, build on it, leave the part out. When you talk to me, call a card by its title, never by its id: ids are only for the block at the end.
` : ""}- Look for the places where the way parts. All together: side by side, nothing to say. One of several (XOR: this library or that one, fix or rewrite): settle it with me now if it can be; if it hangs on what a step before it finds out, keep it as a choice in the plan. One or more of several (OR: which platforms, which extras): the same. For each choice kept, ask me whether it is one of them or one or more, and which options it has.
- Look for the places where a plain row of steps isn't sure enough, and suggest them to me with their price, only where they are worth it:
  - Tries: several agents make the same thing apart from each other, and the best is taken. For what can turn out very differently and can be compared once it is there: a design, a video, an algorithm. It costs that many times the work.
  - A loop: steps are done, then somebody looks, and with a yes they are done once more. For what gets good by looking at it and putting it right: until all tests pass, until nothing in the picture is cut off. What is looked for has to be something one can see or run, not "is it good".
  - A check: nothing goes on before it is confirmed that parts made side by side fit together.
  An agent decides these, and any choice whose answer can be found by looking, measuring or running something. Write down by what (\`by\`), so that somebody who sees only that line can do it: what to run or look at, and what counts. What hangs on my taste or money I decide: leave \`by\` out there.
- One to-do is the rule: one agent, in one session, does the whole of it, and its steps are \`subtasks\`. Each to-do more costs me a look at it and loses what the agent before had learned. Make another one only where
  - both can really be done at the same time, in different files;
  - I have to look at something or choose before the rest can go on;
  - only I can do it (ask someone, get access, try it on a device): that one is mine, with \`"who": "me"\`. Looking at an agent's work is none: I do that after every to-do anyway;
  - it is too much for one session, or belongs in another folder or on another computer.
  Steps that only follow each other, change the same files, or are the tests and docs of a change are no reason.
${board.length ? `- I write down many ideas and keep adding to them, so look first whether this fits into a card that is still in Todo: then it goes there as a note and needs no to-do of its own. A card that is under way or done is never added to; make a to-do after it.
` : ""}- Then list the to-dos you would make (often just one), in order, each beyond the first with its reason in a few words: which ones come after which, which can go side by side, and which stand in an option of a choice${board.length ? ", also with the cards that are there" : ""}. Ask me with the question tool whether to make them, or what to change. Change them until I say yes.

# After my yes

Only then, end your message with this block, exactly once. The board reads it and makes the cards:

\`\`\`tern-plan
{"summary": "What was decided, in 1 to 4 sentences: the goal, what is left out, how to tell it is done",
 "tasks": [
  {"id": "a", "title": "Short, something to do", "after": [], "tags": [], "subtasks": [...], "notes": "What its agent has to know: decisions, files, how to check it"},
  {"id": "b", "title": "…", "after": ["a"], "tags": [], "subtasks": [], "notes": "…", "tries": 3, "best": "By what the best try is taken"}
 ],
 "loops": [{"tasks": ["b"], "question": "Is a test still failing?", "by": "Run npm test. One failure is a yes", "max": 3}],
 "choices": [{"kind": "xor", "question": "Which one?", "by": "What to look at or measure, and what then", "after": ["a"], "options": [{"label": "This", "tasks": ["c"]}, {"label": "That", "tasks": ["d", "e"]}]}]${board.length ? `,
 "into": null,
 "changes": [{"card": "@id of a card in Todo", "after": ["a"], "note": "What its agent has to know now"}],
 "related": [{"a": "b", "b": "@id", "why": "Both change the settings file"}]` : ""}}
\`\`\`

\`choices\`: \`xor\` takes one option, \`or\` one or more; I take them later, when it comes to it, and what isn't taken is left out. \`after\`: what has to be known first. An option may have no to-dos ("leave it"). A to-do that comes after the options goes on with whichever were taken: name the last to-do of each option in its \`after\`. Leave \`choices\` empty when nothing is open. A check is \`{"kind": "and", "question": "Do they fit together?", "by": "…", "after": ["c", "d"], "options": [{"label": "All", "tasks": ["e"]}]}\`.

\`tries\`: only on a to-do made several times, 2 to 5, with \`best\`. \`loops\`: \`tasks\` are all to-dos done again each round, from the first to the last; the question is asked so that yes means once more; \`max\` rounds, then I am asked. What comes after a loop or after tries just names its to-do in \`after\`: it waits for the answer. A to-do is in one loop at most. No to-do for deciding, comparing or looking once more: the question does that. The first round is always done, so its to-do has to be able to find nothing to put right; no choice before a loop that asks the same as the loop. Leave both out when there are none.
${board.length ? `
${into || own.length ? "" : "`into`: `@id` of an idea whose process this belongs in, if I agreed to add it there; else null. "}\`after\` may also name cards of the board, as \`@id\`. \`changes\`: only cards in Todo that have to wait for a new to-do or need a note, and only what I agreed to. \`related\`: a new to-do and a card that touch each other without one having to wait. Leave both empty when there is nothing. When all of it fits into cards in Todo, \`tasks\` is empty and each \`note\` says the whole of what is added there.
` : ""}
When a to-do was reviewed and is good, the ones that come after it start by themselves. Each is given to a fresh agent that sees only its own card and the summary, so write down what it needs. One that comes after others is also told what those said they did, and may go on in the session of the one before; set \`"fresh": true\` on it when it was split off because it is too much for one session. \`after\` holds the ids of the to-dos that must be done first; leave out what isn't really needed, so that the rest can go side by side. Two that change the same files are one to-do, or go one after the other if I have to look in between. No more to-dos than the reasons above ask for.`;
}

const GRILL = "Question me about this one step";
/** The first message of the chat that makes one to-do clear before its agent starts. `notes`, `subtasks`: what stands on it; `idea`: what
 *  it is a step of, {title, notes}; `prior`: [{title, result}] it comes after; `others`: [{title, stage}] of its process. `there` as above. */
export function grill({ task, notes = "", subtasks = [], idea = null, prior = [], others = [], there = null }) {
  return `${GRILL} until nothing that matters is open, the way a "grill me" session does. Another agent does the step afterwards and sees only what is written on it, so what we settle here has to end up there.

# The step

${task}${subtasks.length ? `\n\n${subtasks.map((x) => `- ${x}`).join("\n")}` : ""}${notes ? `\n\n${notes}` : ""}

# Around it
${idea ? `\nIt is one step of: ${idea.title}${idea.notes ? `\n${idea.notes}` : ""}\n` : ""}${prior.length ? `\nIt comes after:\n${prior.map((x) => `- ${x.title}${x.result ? `: ${x.result}` : ""}`).join("\n")}\n` : ""}${others.length ? `\nOther steps, which are not part of it:\n${others.map((x) => `- [${x.stage}] ${x.title}`).join("\n")}\n` : ""}
# How

- Talk in the language the step is written in. Don't change any file in this chat and don't do the step: it is for questions only.
- Look first: read what this is about in the folder${there ? ` (it is ${there.folder ?? "the home folder"} on the machine \`${there.machine}\`; read it with \`hc exec --on ${there.machine} -- <command>\`)` : ""}. Use your tools for reading files rather than shell commands, which need my approval. Never ask me for a fact you can find yourself.
- Ask with your question tool that shows choices (AskUserQuestion, request_user_input, ask_question), not in prose. Give each question 2 to 4 choices, the one you recommend first.
- Each decision opens the ones that hang on it. Ask in rounds; a question that depends on an open one waits for the next round. Push on weak points: what exactly is wanted, edge cases, failure, what could be left out, how to tell that it is done. Stop when nothing that matters is open; a small step may need one round.
- Keep to this step. What turns out to be work of its own, and can't be done by the same agent in the same session, becomes another to-do, only if I agree. Usually there is none.
- Then tell me in a few lines what the step is now, and ask me with the question tool whether to write it down, or what to change. Change it until I say yes.

# After my yes

Only then, end your message with this block, exactly once. The board reads it and writes it on the step:

\`\`\`tern-card
{"title": "Short, something to do: the old title unless it doesn't fit anymore",
 "subtasks": ["The parts of the step, in order", ...],
 "notes": "The whole of what its agent has to know: what was decided and why, files, what is left out, how to check it. It takes the place of the notes above, so take over what still holds",
 "more": [{"title": "Another to-do, if I agreed", "where": "before | after | beside", "notes": "What its agent has to know"}]}
\`\`\`

Leave \`more\` empty when there is none. \`before\`: this step has to wait for it.`;
}

const line = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const list = (x) => (Array.isArray(x) ? x : []);

/** The last block of a kind in an agent's message, read, or null. */
function blockIn(text, kind) {
  const blocks = [...String(text ?? "").matchAll(new RegExp(`^ {0,3}(\`{3,}|~{3,})[ \\t]*${kind}[ \\t]*\\r?\\n([\\s\\S]*?)^ {0,3}\\1[ \\t]*$`, "gm"))];
  try { return JSON.parse(blocks.at(-1)?.[2] ?? "null"); } catch { return null; }
}

/** What a step came to when it was talked through: {title, subtasks, notes, more: [{title, where, notes}]}, or null. */
export function cardIn(text) {
  const raw = blockIn(text, "tern-card"), title = line(raw?.title, 240), subtasks = list(raw?.subtasks).map((a) => line(a, 240)).filter(Boolean).slice(0, 20), notes = String(raw?.notes ?? "").trim().slice(0, 8000);
  if (!notes && !subtasks.length) return null;
  return { title, subtasks, notes, more: list(raw.more).slice(0, 8).map((x) => ({ title: line(x?.title, 240), where: ["before", "beside"].includes(x?.where) ? x.where : "after", notes: String(x?.notes ?? "").trim().slice(0, 4000) })).filter((x) => x.title) };
}

/** The plan in an agent's message: {summary, tasks: [{id, title, after, tags, subtasks, notes, fresh?, me?}], changes: [{card, after, note}],
 *  related: [{a, b, why}], choices: [{kind, question, after, options: [{label, tasks}]}], into}, or null. A card of the board is `@id`. */
export function planIn(text) {
  const raw = blockIn(text, "tern-plan");
  const tasks = list(raw?.tasks).slice(0, 30).map((x, i) => ({ id: line(x?.id, 40) || `#${i}`, title: line(x?.title, 240), after: list(x?.after).map((a) => line(a, 40)), tags: list(x?.tags).map((a) => line(a, 40)).slice(0, 3), subtasks: list(x?.subtasks).map((a) => line(a, 240)).filter(Boolean).slice(0, 12), notes: String(x?.notes ?? "").trim().slice(0, 4000), ...(x?.fresh === true ? { fresh: true } : {}), ...(x?.who === "me" ? { me: true } : {}), ...(x?.who !== "me" && Math.floor(x?.tries) > 1 ? { tries: Math.min(5, Math.floor(x.tries)), best: line(x.best, 1000) } : {}) })).filter((x) => x.title);
  const changes = list(raw?.changes).slice(0, 30).map((x) => ({ card: line(x?.card, 40), after: list(x?.after).map((a) => line(a, 40)), note: String(x?.note ?? "").trim().slice(0, 4000) })).filter((x) => x.card.startsWith("@"));
  // All of it can go into cards that are there.
  if (!tasks.length && !changes.some((x) => x.note)) return null;
  // Only what there is, and never in a circle: a line that would close one is left out.
  const by = new Map(tasks.map((x) => [x.id, x])), ahead = (x, id, seen = new Set()) => x.id === id || x.after.some((a) => by.has(a) && !seen.has(a) && (seen.add(a), ahead(by.get(a), id, seen)));
  for (const x of tasks) { const want = [...new Set(x.after)]; x.after = []; x.want = want; }
  for (const x of tasks) { for (const a of x.want) if (a.startsWith("@") || (by.has(a) && !ahead(by.get(a), x.id))) x.after.push(a); delete x.want; }
  const free = new Set(by.keys()), choices = list(raw.choices).slice(0, 12).map((g) => {
    const options = list(g?.options).slice(0, 8).map((o) => ({ label: line(o?.label, 120), tasks: list(o?.tasks).map((a) => line(a, 40)).filter((a) => free.delete(a)) })).filter((o) => o.label), mine = options.flatMap((o) => o.tasks);
    // What is decided first can't stand in one of its own options, nor come after one.
    return { kind: ["or", "and"].includes(g?.kind) ? g.kind : "xor", ...(line(g?.by, 1000) ? { by: line(g.by, 1000) } : {}), question: line(g?.question, 240), after: [...new Set(list(g?.after).map((a) => line(a, 40)))].filter((a) => a.startsWith("@") || (by.has(a) && !mine.some((m) => ahead(by.get(a), m)))), options };
  }).filter((g) => (g.kind === "and" ? g.options.length === 1 && g.after.length > 0 : g.options.length > 1) && g.question);
  const once = new Set(by.keys()), loops = list(raw.loops).slice(0, 8).map((w) => ({ tasks: [...new Set(list(w?.tasks).map((a) => line(a, 40)))].filter((a) => !by.get(a)?.me && once.delete(a)), question: line(w?.question, 240), by: line(w?.by, 1000), ...(Math.floor(w?.max) > 0 ? { max: Math.min(20, Math.floor(w.max)) } : {}) })).filter((w) => w.tasks.length);
  return { summary: String(raw.summary ?? "").trim().slice(0, 2000), tasks, choices, ...(loops.length ? { loops } : {}), into: /^@\S+$/.test(raw.into ?? "") ? line(raw.into, 40) : null,
    changes,
    related: list(raw.related).slice(0, 30).map((x) => ({ a: line(x?.a, 40), b: line(x?.b, 40), why: line(x?.why, 300) })).filter((x) => x.a && x.b && x.a !== x.b) };
}

/** A chat's answer as the person reads it: the block for the board is a list of its to-dos. */
export function readable(text) {
  text = plain(text);
  // What the board asks for the person is long: they see their idea.
  if (text?.startsWith(ASK)) return `**Plan this idea**\n\n${/\n# The idea\n\n([\s\S]*?)\n\n?(?:## The process it belongs to|## What else is on the board|# How)/.exec(text)?.[1].trim() ?? ""}`;
  if (text?.startsWith(GRILL)) return `**Make this step clear**\n\n${/\n# The step\n\n([\s\S]*?)\n\n# Around it\n/.exec(text)?.[1].trim() ?? ""}`;
  if (text?.includes("tern-card")) text = text.replace(/^ {0,3}(`{3,}|~{3,})[ \t]*tern-card[ \t]*\r?\n[\s\S]*?(?:^ {0,3}\1[ \t]*$|$(?![\s\S]))/gm, (block) => {
    const c = cardIn(block);
    return c ? [`**Written on the step${c.title ? `: ${c.title}` : ""}**`, c.subtasks.map((x) => `- ${x}`).join("\n"), c.notes, c.more.length && `**Also to do**\n\n${c.more.map((x) => `- ${x.title}`).join("\n")}`].filter(Boolean).join("\n\n") : "_The step…_";
  });
  if (!text?.includes("tern-plan")) return text;
  return text.replace(/^ {0,3}(`{3,}|~{3,})[ \t]*tern-plan[ \t]*\r?\n[\s\S]*?(?:^ {0,3}\1[ \t]*$|$(?![\s\S]))/gm, (block) => {
    const plan = planIn(block);
    if (!plan) return "_The to-dos…_";
    const at = new Map(plan.tasks.map((x, i) => [x.id, i + 1]));
    if (!plan.tasks.length) return `**Added to to-dos that are there**\n\n${plan.changes.filter((x) => x.note).map((x) => `- ${x.note.replace(/\s+/g, " ")}`).join("\n")}`;
    return `**To-dos for the board**\n\n${plan.tasks.map((x, i) => `${i + 1}. ${x.title}${x.me ? " (yours)" : ""}${x.tries ? ` (${x.tries} tries, the best is taken)` : ""}${x.after.length ? ` (after ${x.after.map((a) => at.get(a) ?? "a card on the board").join(", ")})` : ""}`).join("\n")}${plan.choices.map((g) => `\n\n**${{ xor: "One of", or: "One or more of", and: "Checked first" }[g.kind]}:** ${g.question}\n${g.options.map((o) => `- ${o.label}${o.tasks.length ? ` (${o.tasks.map((a) => at.get(a)).join(", ")})` : ""}`).join("\n")}`).join("")}${(plan.loops ?? []).map((w) => `\n\n**Again and again:** ${w.tasks.map((a) => at.get(a)).join(", ")}, as long as: ${w.question || "it isn't good"}`).join("")}`;
  });
}
