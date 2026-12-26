// Gives a card of the to-do board to an agent that already runs in a terminal, as its prompt: through herdr-core
// (`hc send`, which waits for what a person is typing there).
import { exec } from "herdr";

/** False: it went in, but the agent didn't start on it. Throws with what went wrong, in words for the person. */
export async function send(terminal, text) {
  // A draft in the terminal can hold the message for a minute.
  const r = await exec("hc", ["send", "--json", "--", terminal, text], { timeout: 90_000 });
  if (r.code === 0) { try { const { started, status } = JSON.parse(r.stdout); return started !== false || status === "working" || text.startsWith("/"); } catch { return true; } }
  let said = (r.stderr || r.stdout).trim();
  try { const e = JSON.parse(said); said = e.error?.message ?? e.message ?? e.error ?? said; } catch {}
  throw new Error(String(said).replace(/^error:\s*/i, "") || `hc send ended with ${r.code}`);
}
