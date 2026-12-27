// Tern's seven colors, for what is told apart by color: the git graph's lanes and marks, the bots and the Spaces.
// The darker value of each is for a light theme. On a dark one Sparkling Grape is lifted: as it is (#773376) a thin line is lost.
import { darkGround } from "./ui.js";

export const PALETTE = [
  { id: "aqua", name: "Aqua Splash", dark: "#85ced1", light: "#1d7479" },
  { id: "orange", name: "Vivid Orange", dark: "#ff5f00", light: "#c24600" },
  { id: "jasmine", name: "Jasmine Green", dark: "#7ec845", light: "#3f7f17" },
  { id: "grape", name: "Sparkling Grape", dark: "#b45cb2", light: "#773376" },
  { id: "dove", name: "Fruit Dove", dark: "#ce5b78", light: "#b03f5e" },
  { id: "sun", name: "Summer Sun", dark: "#f5dc3f", light: "#8a6d00" },
  { id: "coral", name: "Coral Red", dark: "#ff4040", light: "#c92a2a" },
];
/** Herdr keeps a Space's color as the name of a terminal color: what each is here. */
export const SPACE = { ansi6: "aqua", ansi3: "sun", ansi4: "orange", ansi5: "grape", ansi2: "jasmine", ansi1: "coral" };

const shade = (c) => c[darkGround() ? "dark" : "light"];
/** The n-th color, over again from the start after the last. */
export const lane = (n) => shade(PALETTE[n % PALETTE.length]);
/** A color by its id. */
export const swatch = (id) => shade(PALETTE.find((c) => c.id === id));
/** A Space's color, from what Herdr keeps for it: a terminal color's name or "#rrggbb". */
export const spaceInk = (kept) => (/^#[0-9a-f]{6}$/i.test(kept ?? "") ? kept : swatch(SPACE[kept] ?? "aqua"));
