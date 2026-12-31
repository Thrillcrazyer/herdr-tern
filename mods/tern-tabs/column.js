// Whether the column at the right is there. It holds the Todo shelf over the panel. With no panel open the shelf stands beside the board over
// the panes (tern/shelfview.js) and the column goes; with that board switched off, only while the shelf is folded. Nothing here asks Herdr.

/** What the layout has to do with the column now: "show", "hide" or null. `panel`: the column, `body`: the panel in it, `folded`: the shelf is only its bar, `board`: the board is there. */
export function columnDue(panel, body, folded, board = false) {
  if (!panel || !body) return null;
  const empty = Boolean(body.hidden) && (folded || board);
  if (empty) return panel.hidden ? null : "hide";
  return panel.hidden && body.hidden ? "show" : null; // with a panel in it, whoever opens that one shows the column too
}

const ROOM = { wide: 288, bar: 148, small: 60 };
/** How wide the shelf's bar in the tab row is, with the room beside it. */
export const roomFor = (form) => ROOM[form] ?? 0;
/** Which form fits: `spare` is what the tab row has over what the shown tab and the panels' buttons need. It is never left out. */
export const formFor = (spare) => (spare >= ROOM.wide + 160 ? "wide" : spare >= ROOM.bar ? "bar" : "small");

/** What the bar says of what the shelf shared. What was done counts only on its own day. */
export function says(shelf, today) {
  const left = shelf?.open ?? 0, dues = shelf?.dues ?? [], done = shelf?.done?.day === today ? shelf.done.n : 0;
  const now = left - dues.filter((d) => d > today).length;
  return { left, late: dues.some((d) => d < today), share: done ? done / (done + now) : 0, first: left ? shelf?.first ?? "" : "", count: left ? `${left} left` : done ? "All done" : "" };
}
