// Ctrl-click on a file in a terminal: it opens beside the terminal, a page or a PDF in Tern's reader and any other as text.
import { exec, window as win } from "herdr";
import { openFile, openPage } from "./api.js";

export async function handleLink({ link, source }) {
  if (link.kind !== "file" || !link.path || !source.pane) return "pass";
  if (/\.(x?html?|pdf)$/i.test(link.path)) { if (source.machine) return "pass"; openPage(link.path, { cwd: source.cwd }); return "handled"; }
  // A folder, or something that isn't there, is Herdr's to deal with.
  const local = !source.machine && win()?.platform === "windows";
  const r = local ? null : await exec("test", ["-f", link.path], { on: source.machine }).catch(() => ({ code: 1 }));
  if (r && r.code !== 0) return "pass";
  if (local && !/\.[^.\\/]+$/.test(link.path)) return "pass";
  openFile(link.path, { on: source.machine, line: link.line });
  return "handled";
}
