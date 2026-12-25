// Ctrl-click on an .html or .pdf file in a terminal: it opens in Tern's page reader beside the terminal.
import { openPage } from "./api.js";

export async function handleLink({ link, source }) {
  if (link.kind !== "file" || !link.path || source.machine || !source.pane) return "pass";
  openPage(link.path, { cwd: source.cwd });
  return "handled";
}
