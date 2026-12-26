// The questions an agent asks with choices (ACP's form elicitation): Claude Code's AskUserQuestion,
// Codex's request_user_input, Antigravity's ask_question and the forms of MCP servers, made into one shape the panel can draw.

const str = (v, n) => String(v ?? "").slice(0, n);
const NONE = "None of the above"; // Codex's own choice for "something else", which goes with a note

function choices(p) {
  const list = (p.oneOf ?? p.anyOf ?? p.enum?.map((v, i) => ({ const: v, title: p.enumNames?.[i] })))?.filter((o) => o?.const != null);
  if (list?.length) return list.map((o) => ({ value: o.const, label: str(o.title ?? o.const, 300), note: str(o.description, 1000), preview: str(o._meta?.["_claude/askUserQuestionOption"]?.preview, 6000) }));
  return p.type === "boolean" ? [{ value: true, label: "Yes" }, { value: false, label: "No" }] : null;
}

/** `{fields}` of a request, or null when it asks for something that can't be drawn. */
export function readForm({ mode, requestedSchema: schema } = {}) {
  if (mode !== "form") return null;
  const all = schema?.properties ?? {}, required = new Set(schema?.required ?? []), own = new Map(), fields = [];
  // The free text that belongs to a question comes as a field of its own.
  for (const [id, p] of Object.entries(all)) {
    const of = p?._meta?.codex?.role === "user_note" ? p._meta.codex.questionId : /^(.+)_(?:custom|other)$/.exec(id)?.[1];
    if (of && p.type === "string" && !p.enum && !p.oneOf && Object.hasOwn(all, of) && choices(all[of].type === "array" ? all[of].items ?? {} : all[of])) own.set(of, id);
  }
  const notes = new Set(own.values());
  for (const [id, p] of Object.entries(all)) {
    if (notes.has(id)) continue;
    const many = p?.type === "array", options = choices(many ? p.items ?? {} : p ?? {});
    if (!options && !["string", "number", "integer"].includes(p?.type)) return null;
    // Codex has the question in the title and its short name in the description; Claude the other way round.
    const codex = p._meta?.codex != null, [head, text] = codex ? [p.description, p.title] : [p.title, p.description];
    const [name, asks] = text ? [head, text] : own.has(id) ? ["", head] : [head, ""]; // Antigravity has only the title
    const first = [].concat(p.default ?? []);
    fields.push({
      id, head: str(name, 80), text: str(asks, 4000), kind: many ? "many" : options ? "one" : p.type === "string" ? "text" : "number",
      options: options ?? [], other: own.get(id) ?? null, required: required.has(id), secret: p._meta?.codex?.isSecret === true,
      picks: options ? options.flatMap((o, i) => (first.includes(o.value) ? [i] : [])) : [], typed: options ? "" : str(first[0], 4000),
    });
  }
  return fields.length ? { fields } : null;
}

/** What the panel gets: the values stay here, it answers with the places of the choices. */
export const shownForm = (form) => form && { fields: form.fields.map(({ options, other, ...f }) => ({ ...f, other: other != null, options: options.map(({ value, ...o }) => o) })) };

/** The content of an answer, from `{field id: {picks: [0, 2], text}}`. */
export function fillForm(form, given) {
  const content = {};
  for (const f of form.fields) {
    const g = (Object.hasOwn(given ?? {}, f.id) && given[f.id]) || {}, text = str(g.text, 20_000).trim();
    let picks = f.options.filter((_, i) => g.picks?.includes(i)).map((o) => o.value);
    if (f.other && text && !picks.length) picks = f.options.filter((o) => o.value === NONE).map((o) => o.value);
    if (f.kind !== "many") picks = picks.slice(0, 1);
    if (f.required && !text && !picks.length) throw new Error(`Still to answer: ${f.head || f.text || f.id}`);
    if (picks.length) content[f.id] = f.kind === "many" ? picks : picks[0];
    if (!text) continue;
    if (f.other) content[f.other] = text;
    else if (f.kind === "text") content[f.id] = text;
    else if (f.kind === "number") {
      if (!Number.isFinite(Number(text))) throw new Error(`Not a number: ${text}`);
      content[f.id] = Number(text);
    }
  }
  return content;
}
