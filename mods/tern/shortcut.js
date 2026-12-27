// The key bound to a command, as a menu shows it.
const PC = { ctrl: "Ctrl", secondary: "Ctrl", alt: "Alt", shift: "⇧", cmd: "Super", super: "Super", win: "Super", fn: "Fn" };
const MAC = { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘", secondary: "⌘", super: "⌘", win: "⌘", fn: "Fn" };
const NAMED = { escape: "Esc", pageup: "Page Up", pagedown: "Page Down" };

/** `bindings`: keys(); `command`: as keys.json names it ("pane.split:right"). "" when no key is bound. */
export function shortcut(bindings, command, mac = false) {
  const bound = bindings.find((b) => b.section === "global" && b.action === command)?.keys ?? "", names = mac ? MAC : PC;
  return bound.split(/\s+/).filter(Boolean).map((stroke) => {
    const parts = stroke.split(/-(?!$)/); // "ctrl--" is Ctrl and the minus key
    const key = parts.pop();
    return [...parts.map((m) => names[m.toLowerCase()] ?? m), NAMED[key] ?? key[0].toUpperCase() + key.slice(1)].join(mac ? "" : " ");
  }).join(", ");
}
