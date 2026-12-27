// The manager of a Space's board: a chat that knows the cards and their agents, answers about them, and says what it would
// change. It changes nothing itself: its proposal comes as a block in its answer, the chat shows it with buttons, and the
// board does what the person agreed to.

const ASK = "You are the manager of this board";
const DO = ["idea", "plan", "start", "tell", "after", "edit", "done", "delete", "choose"];

/** The chat's first message. `file`: where the board writes what is going on; `there`: the computer its agents work on. */
export function brief({ space, file, folder = null, there = null }) {
  return `${ASK}, for the Space "${space}". I ask you what is going on and what should happen; you find out, answer, and propose changes.

# What you can see

- \`${file}\` holds the board as it is now: every card with its stage, its agent and what that agent is at, what it was asked, and what comes after what. It changes all the time, so read it again before every answer.
- What an agent did or said: \`hc read --lines 200 <address>\`, with the address from that file.
- The work itself is in ${folder ? `\`${folder}\`` : "the Space's folder"}${there ? ` on the machine \`${there}\`: \`hc exec --on ${there} -- <command>\`` : ""}.

# How the board works

An idea is planned with me into to-dos, which make up its process: what comes after what, side by side, or in the options of a choice (one of them, or one or more), of which I take what I want; I start the first; its agent works in a tab (Doing), then it is reviewed (Review / Fix): by another agent, which sends it back when something is wrong, by me, or by both, as I set it for the process or the card. Then it is Done, and I start what comes after it, unless Auto start is on for the board: then it begins by itself, up to the first one I check myself. I can pick an agent and a model for each to-do. Agents add blocks of their own while they work; with Auto start on, those start beside them at once. Some to-dos are mine: no agent does them, I do, and say what came of it. What an agent is asked later stays on the same card. New work always begins as an idea, never as a to-do.

# What you do

- Talk in the language I use, or that of the cards until I wrote something. Be short: what is stuck or waits for me first, then the rest. Call a card by its title, never by its id.
- Only read. Don't change files, don't type into agents, don't start anything: propose it.
- To propose, end your message with one block like this. I see it as a list with buttons, so don't ask again whether you may, and never say that it is done:

\`\`\`tern-board
{"actions": [
  {"do": "idea", "title": "New work, in a line", "notes": "What is known about it", "plan": true},
  {"do": "plan", "card": "@id"},
  {"do": "start", "card": "@id"},
  {"do": "tell", "card": "@id", "text": "What its agent should do as well"},
  {"do": "after", "card": "@id", "after": ["@id"]},
  {"do": "edit", "card": "@id", "title": "...", "notes": "..."},
  {"do": "done", "card": "@id", "text": "What came of it: only for a to-do of mine, from what I told you"},
  {"do": "choose", "card": "@id of a choice", "options": ["What to take"]},
  {"do": "delete", "card": "@id"}, ...
]}
\`\`\`

\`plan\` is for ideas and opens the questions that make its to-dos. \`start\`, \`after\` are for cards in Todo; \`after\` is the whole list of what it waits for, \`[]\` for nothing. \`tell\` is for cards in Doing, Review / Fix or Done: small things that belong to that card; anything else is an idea. \`edit\` replaces what it names. \`done\` is for cards in Review / Fix, and for my own in Todo once I said that I did it. \`choose\` names everything that is to be taken, by its label. An idea that belongs in a process that is there: \`"into": "@id"\` with that process's idea. Propose only what I asked for or what clearly helps, and nothing when I only asked a question.

Begin now: read the board and tell me in a few lines where things stand.`;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*tern-board[ \t]*\r?\n([\s\S]*?)(?:^ {0,3}\1[ \t]*$|$(?![\s\S]))/gm;
const str = (x, n) => String(x ?? "").trim().slice(0, n);

/** What an answer proposes: [{do, card, …}], or null. */
export function actionsIn(text) {
  if (!text?.includes("tern-board")) return null;
  let raw;
  try { raw = JSON.parse([...text.matchAll(FENCE)].at(-1)?.[2] ?? "null"); } catch { return null; }
  const out = (Array.isArray(raw?.actions) ? raw.actions : []).slice(0, 20).map((x) => {
    const card = str(x?.card, 40).replace(/^@/, ""), what = x?.do;
    if (!DO.includes(what) || (what !== "idea" && !card)) return null;
    const a = { do: what, ...(what === "idea" ? {} : { card }) };
    if (what === "idea") { a.title = str(x.title, 240).replace(/\s+/g, " "); a.notes = str(x.notes, 4000); a.plan = x.plan === true; if (str(x.into, 40)) a.into = str(x.into, 40).replace(/^@/, ""); return a.title ? a : null; }
    if (what === "tell") { a.text = str(x.text, 4000); return a.text ? a : null; }
    if (what === "done" && str(x.text, 1500)) a.text = str(x.text, 1500);
    if (what === "after") { if (!Array.isArray(x.after)) return null; a.after = x.after.map((y) => str(y, 40).replace(/^@/, "")).filter(Boolean); }
    if (what === "edit") { if (typeof x.title === "string" && x.title.trim()) a.title = str(x.title, 240).replace(/\s+/g, " "); if (typeof x.notes === "string") a.notes = str(x.notes, 4000); if (a.title == null && a.notes == null) return null; }
    if (what === "choose") { a.options = (Array.isArray(x.options) ? x.options : []).map((y) => str(y, 120)).filter(Boolean); if (!a.options.length) return null; }
    return a;
  }).filter(Boolean);
  return out.length ? out : null;
}

/** An action in words: {verb, what, more}. `names`: the cards' titles by id. */
export function inWords(a, names = {}) {
  const name = (id) => names[id] ?? "a card that is gone";
  if (a.do === "idea") return { verb: a.plan ? "New idea, then plan it" : "New idea", what: a.title, more: [a.into && `into: ${name(a.into)}`, a.notes].filter(Boolean).join("\n") };
  const verb = { plan: "Plan", start: "Start", tell: "Ask its agent", after: "Order", edit: "Edit", done: "Done", delete: "Delete", choose: "Take" }[a.do];
  const more = a.do === "tell" || (a.do === "done" && a.text) ? a.text : a.do === "choose" ? a.options.join(", ") : a.do === "after" ? (a.after.length ? `after ${a.after.map(name).join(", ")}` : "waits for nothing") : a.do === "edit" ? [a.title && `Title: ${a.title}`, a.notes != null && `Notes: ${a.notes || "none"}`].filter(Boolean).join("\n") : "";
  return { verb, what: name(a.card), more };
}

/** The answer without its block, and the first message in a word. */
export function plain(text) {
  if (text?.startsWith(ASK)) return "**Manage this board**";
  return text?.includes("tern-board") ? text.replace(FENCE, "").trimEnd() : text;
}

/** One name for a proposal, the same whenever it is drawn. */
export function idOf(key, text) { let h = 5381; for (const c of [...text.matchAll(FENCE)].at(-1)?.[2] ?? "") h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return `${key}:${h.toString(36)}`; }
