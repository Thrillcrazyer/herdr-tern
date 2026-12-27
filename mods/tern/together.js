// The agents of a Space's to-dos stand on one screen: each gets a pane in the tab where the others are.

const LEAST = { w: 480, h: 300 }; // what a new pane and the one it is split from keep
const FEW = 6; // up to so many share a tab also where that makes them smaller

/** The pane to split so that all stay about as large, which way, and what each half is then. `list`: a tab's panes,
 *  [{pane, w, h}], without w where the size isn't known. Null: the tab is full. */
export function spot(list) {
  const known = list.filter((p) => p.w && p.h).sort((a, b) => b.w * b.h - a.w * a.h), cut = (p, direction) => ({ pane: p.pane, direction, half: direction === "right" ? { w: p.w / 2, h: p.h } : { w: p.w, h: p.h / 2 } });
  for (const p of known) {
    const right = p.w / 2 >= LEAST.w, down = p.h / 2 >= LEAST.h;
    if (right || down) return cut(p, (p.w > p.h * 1.15 && right) || !down ? "right" : "down");
  }
  if (!list.length || list.length >= FEW) return null;
  if (known.length) return cut(known[0], known[0].w > known[0].h * 1.15 ? "right" : "down");
  return { pane: list.at(-1).pane, direction: list.length % 2 ? "right" : "down", half: null };
}

/** Which of the Space's tabs to try, in order: where the most of its to-dos' agents are (the shown one, when it has any),
 *  then the shown one. `panes`: [{tab, terminal}], `runs`: the terminals of the to-dos. */
export function tabsFor(shown, panes, runs) {
  const n = new Map();
  for (const p of panes) if (p.terminal && runs.has(p.terminal)) n.set(p.tab, (n.get(p.tab) ?? 0) + 1);
  return [...new Set([...(n.has(shown) ? [shown] : []), ...[...n].sort((a, b) => b[1] - a[1]).map(([id]) => id), ...(shown ? [shown] : [])])];
}

export const windows = (folder) => /^(?:[a-z]:[\\/]|\\\\)/i.test(folder);

// As Herdr starts an agent in a new tab: in the person's own shell, which stays when the agent ends. A split takes no folder.
const SH = `cd -- "$1" || exit 1
shift
shell=\${SHELL:-/bin/sh}
case "\${shell##*/}" in
  fish) exec "$shell" -lic 'command $argv[2..]; exec $argv[1] -li' "$shell" "$@" ;;
  sh|bash|zsh|dash|ksh) exec "$shell" -lic '"$@"; exec "$0" -li' "$shell" "$@" ;;
  *) exec sh -c '"$@"; exec "\${SHELL:-sh}" -i' sh "$@" ;;
esac`;
// PowerShell also ends a string at the typographic single quotes.
const quoted = (s) => `'${String(s).replace(/['‘’‚‛]/g, "$&$&")}'`;

/** What a pane runs to have `argv` at work in `folder`. */
export const command = (folder, argv) => (windows(folder)
  ? ["pwsh", "-NoExit", "-Command", `Set-Location -LiteralPath ${quoted(folder)}; & ${argv.map(quoted).join(" ")}`]
  : ["sh", "-c", SH, "sh", folder, ...argv]);
