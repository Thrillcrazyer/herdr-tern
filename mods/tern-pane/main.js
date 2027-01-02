// A terminal's surroundings in Tern: its header (props { pane, terminal }), its right-click menu
// (props { tab, target }, the layout's `terminal_menu`) and the choice of an agent (props { pick: pane }).
import { View } from "gpui-kit";
import { props } from "herdr";
import { Header } from "./header.js";
import { lively } from "./herd.js";
import { Menu, Picker } from "./menu.js";

export default class TernPane extends View {
  init(_props, cx) { const p = props() ?? {}; this.face = p.pick ? new Picker(cx) : p.target ? new Menu(cx) : new Header(); }
  render(cx) { return lively(this, cx, () => this.face.render(cx)); }
}
