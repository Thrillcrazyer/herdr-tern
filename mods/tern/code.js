// The colors of a file's code, for the Git panel.

const TEXT = String.raw`"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|${"`"}(?:\\.|[^${"`"}\\])*${"`"}`, NUMBER = String.raw`\b(?:0[xob][\da-f_]+|\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?)\b`, WORD = String.raw`[\p{L}_$][\p{L}\p{N}_$]*`;
const SLASH = String.raw`\/\/.*|\/\*.*?(?:\*\/|$)|^\s*\*(?:\s.*|\/.*|$)`, HASH = String.raw`(?:^|(?<=\s))#.*`;
const kind = (comment, words, flags = "giu") => ({ find: new RegExp(`(${comment})|(${TEXT})|(${NUMBER})|(${WORD})`, flags), words: new Set(words.split(" ")) });
const C = "as async await break case catch class const continue default defer delete do else enum export extends extern false finally fn for from func function go if impl implements import in interface let loop match mod mut namespace new nil null of override package private protected public pub readonly return self static struct super switch this throw trait true try type typeof undefined union unsafe use using var virtual void where while yield int bool char float double long string auto";
const KINDS = {
  c: kind(SLASH, C),
  hash: kind(HASH, "and as assert async await break case class continue def del do done elif else end esac except export False fi finally for from function global if import in is lambda local match None nonlocal not or pass raise return self then True try until while with yield"),
  data: kind(HASH, "true false null yes no on off FROM RUN COPY ADD ENV ARG CMD ENTRYPOINT WORKDIR EXPOSE USER LABEL VOLUME"),
  css: kind(String.raw`\/\*.*?(?:\*\/|$)`, "important inherit initial unset none auto"),
  markup: kind("<!--.*?(?:-->|$)", ""),
  sql: kind("--.*", "select from where insert into update delete create table drop alter join left right inner on group by order limit and or not null values set as distinct primary key"),
};
const ENDS = { c: "js jsx ts tsx mjs cjs mts cts java kt cs go rs c cc cpp cu h hpp swift dart vue svelte php json jsonc proto", hash: "py pyi rb sh bash zsh fish pl r jl ps1", data: "yml yaml toml ini conf cfg env dockerfile makefile cmake", css: "css scss less", markup: "html htm xml svg", sql: "sql" };
const BY = new Map(Object.entries(ENDS).flatMap(([k, ends]) => ends.split(" ").map((e) => [e, k])));

/** The kind of code a path holds, or null: prose and unknown files stay plain. */
export const language = (path) => BY.get(path.split("/").pop().split(".").pop().toLowerCase()) ?? null;

/** A line in pieces, {text, tone}: keyword, string, number, comment or null. A line alone is looked at, as a diff
 *  can begin anywhere. Null: nothing in it has a color. */
export function pieces(line, lang) {
  const k = KINDS[lang], out = [];
  if (!k) return null;
  let at = 0;
  for (const m of line.matchAll(k.find)) {
    const tone = m[1] != null ? "comment" : m[2] != null ? "string" : m[3] != null ? "number" : k.words.has(lang === "sql" ? m[0].toLowerCase() : m[0]) ? "keyword" : null;
    if (!tone) continue;
    if (m.index > at) out.push({ text: line.slice(at, m.index), tone: null });
    out.push({ text: m[0], tone });
    at = m.index + m[0].length;
  }
  if (!out.length) return null;
  if (at < line.length) out.push({ text: line.slice(at), tone: null });
  return out;
}
