// The stack's stages: what each agent is told. A fresh agent does each one; what it has to know from
// the one before stands in that one's result file.
export const DIR = ".stack";
export const STAGES = [
  { key: "design", name: "Design", doing: "asks you until the design is settled" },
  { key: "tidy", name: "Tidy", doing: "puts the code in order, without changing what it does" },
  { key: "build", name: "Build", doing: "makes the change" },
  { key: "check", name: "Check", doing: "reviews and tests it with fresh eyes" },
];
export const fileOf = (n, what) => `${DIR}/${n + 1}-${STAGES[n].key}${what}.md`;
export const taskOf = (n) => fileOf(n, ".task");
export const resultOf = (n) => fileOf(n, "");

const RESULT = {
  design: `Goal, in two sentences. Every decision, with its reason. What is out of scope. Files that change. What to tidy first (or "nothing"). The steps of the change. How to tell that it works: the commands to run, what to look at.`,
  tidy: `What was put in order and why. The checks you ran, before and after, with their outcome. Anything the design got wrong about the code.`,
  build: `What changed, by file. The checks you ran, with their real outcome. Where you left the design and why. What isn't done.`,
  check: `A short summary for the person: what they get. Bugs you found, and which of them you fixed. Checks run, with their real outcome. What nobody has checked. How to try it, and how to merge it.`,
};

const WORK = {
  design: () => `Interview the person until you both see the same design. Don't write or change any code in this stage.

- Look first: read the code this is about. Never ask for a fact you can find yourself.
- Think of the design as a tree: each decision opens the ones that hang on it. Ask in rounds, and in a round ask every question whose ground is already settled. A question that depends on an open one waits for a later round.
- Number the questions. Give each your recommended answer, worded so that "yes" accepts it, then wait for the answers.
- Push on weak points: edge cases, failure, what existing users notice, what could be left out.
- When no question is open, sum the design up and ask whether that is it. Write the result file only after the person said yes.`,
  tidy: () => `Put the code in order so that the change becomes easy to make. Behavior stays exactly as it is.

- Only what the design named, or what plainly stands in the change's way: names, duplication, a function that does two things, dead code in those files. Not the rest of the project.
- Run the project's checks before you start and again after. No checks there? Say so in the result and keep the steps small.
- If nothing needs tidying, change nothing and say so. That is a good result.`,
  build: () => `Make the change the design describes.

- Follow its decisions. If one turns out to be wrong, take the smallest departure that works and write it down; if it changes what the person gets, ask them first.
- Match the code around you. Add tests where the project has them.
- Run the checks. Report what they really said.`,
  check: (r) => `You didn't write this change. Find out whether it is right.

- Read the design, then the whole change${r.branch ? `: \`git diff ${r.base}...HEAD\`` : " in the files the build stage names"}. Compare the two: what is missing, what is extra?
- Look for real bugs: wrong results, crashes, lost data, broken callers. Prove each one before you believe it. Leave taste alone.
- Run every check, and try the thing itself as a person would.
- Fix the bugs you proved, with small changes, and run the checks again.`,
};

/** The task file of stage `n` for the stack `r`. */
export function task(r, n) {
  const s = STAGES[n], before = STAGES.slice(0, n).map((_, i) => `- \`${resultOf(i)}\``).join("\n");
  return `# ${s.name} (stage ${n + 1} of ${STAGES.length})

You are one of ${STAGES.length} agents that take a card from a to-do board to finished work, one after another: ${STAGES.map((x) => x.name).join(", ")}. This stage is yours; leave the others to the others.

## The card

The person wrote it before you began. What it settles is settled; what it leaves open is what there is to find out.

${r.card.split("\n").map((l) => `> ${l}`.trimEnd()).join("\n")}

${before ? `## What the stages before you wrote: read it first\n\n${before}\n\n` : ""}## Your work

${WORK[s.key](r)}

## Rules

- Talk with the person in the language the card is written in.
- ${r.branch ? `You are on the branch \`${r.branch}\`, in a worktree of its own (from \`${r.base.slice(0, 10)}\` of ${r.folder}${r.machine ? `, on the machine ${r.machine}` : ""}). ${n ? "Commit your work here, in commits that each make sense. " : ""}Never push, merge or switch branches: that is the person's to do.` : "This folder isn't a git repository: there is no undo. Keep changes small, and don't delete what you didn't make."}
${r.dirty ? `- ${r.dirty} files in ${r.folder} have uncommitted changes, which are NOT in this branch.${n ? "" : " If the card is about them, tell the person in your first round."}\n` : ""}- Keep \`${DIR}/\` out of commits. Don't start other agents with \`hc run\`.

## When you are done

Write \`${resultOf(n)}\`, as the last thing you do: the next stage starts as soon as it is there. Its first line is \`Status: done\`, or \`Status: blocked\` when you can't go on without the person (then tell them what you need, and write it again once you have it). After that line:

${RESULT[s.key]}
`;
}

/** What a result file says: "done", "blocked", "skipped", or null while there is none. */
export const verdict = (text) => /^\s*(?:[#*_>`\s]*)status\**\s*:\**\s*`?(done|blocked|skipped)\b/i.exec(text ?? "")?.[1].toLowerCase() ?? null;
