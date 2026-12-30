// Execution Flow builder: converts a chat's entries, a terminal agent's JSONL log, or fallback
// screen prompts into a turn-grouped visual flow graph with tool groups and subagent branches.
// Pure module — nothing drawn or read from disk here, so it is fast and testable in Node.

const clip = (s, n = 120) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

const NAMES = { read: "Read", search: "Search", edit: "Edit", shell: "Shell", plan: "Plan", error: "Failed", tool: "Tools" };

const KIND = { read: "read", edit: "edit", delete: "edit", move: "edit", search: "search", fetch: "search", execute: "shell" }; // as the bridge names them
const WORDS = [
  ["edit", "edit write patch create delete remove rename replace update"],
  ["shell", "run exec bash shell cmd command powershell pwsh terminal git npm node pytest cargo"],
  ["search", "search grep find glob rg web fetch browse lookup"],
  ["read", "read view open cat ls list inspect stat"],
].map(([k, w]) => [k, new Set(w.split(" "))]);
/** Classifies a tool call into a group: by the kind it came with, else by its name. What it was given says nothing: a file can be called agent.js. */
export function classifyTool(title, status = "", kind = null) {
  if (status === "failed" || status === "error") return "error";
  const name = String(title ?? "").trim().split(/[:\s]/)[0], words = name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (/^(task|agent)$/i.test(name) || words.includes("subagent") || (words.includes("agent") && words.includes("spawn"))) return "subagent";
  if (/^(Task|Todo)[A-Z]/.test(name)) return "tool"; // its own list of what to do
  return KIND[kind] ?? WORDS.find(([, w]) => words.some((x) => w.has(x)))?.[0] ?? "tool";
}
/** One word for how the bridge and the logs call it. */
const stateOf = (s) => (["failed", "error"].includes(s) ? "failed" : ["running", "pending", "in_progress"].includes(s) ? "running" : "done");

/** What a call was about, short: of a path only the file. */
const brief = (title) => { const s = String(title ?? "").replace(/^[\w-]+: /, "").trim(); return /^(?:[A-Za-z]:|~|\.{0,2})?[\\/][^\s"']*$/.test(s) || /^[\w.@-]+(?:[\\/][\w.@-]+)+$/.test(s) ? s.split(/[\\/]/).filter(Boolean).at(-1) : s; };

function summarizeGroup(kind, items) {
  const failed = items.some((i) => i.status === "failed"), running = items.some((i) => i.status === "running");
  const status = failed ? "error" : running ? "working" : "done";
  const label = items.length === 1 ? NAMES[kind] : `${NAMES[kind]} ${items.length}`, subtitle = clip(items.map((i) => brief(i.title)).join(", "), 60);
  return { kind, label, subtitle, status, count: items.length, items };
}

function finalizeTurn(raw, index) {
  const prompt = clip(raw.prompt || "(No prompt text)", 80);
  const fullPrompt = String(raw.prompt ?? "").trim();
  const result = clip(raw.result || "", 80);
  const fullResult = String(raw.result ?? "").trim();
  const going = raw.state === "working";
  // What had no answer when the turn ended isn't running anymore.
  const tools = (raw.tools ?? []).map((t) => ({ ...t, status: stateOf(t.status) === "running" && !going ? "done" : stateOf(t.status) }));
  const subagents = (raw.subagents ?? []).map((s) => (s.status === "working" && !going ? { ...s, status: "done" } : s));
  const groups = [];
  const buckets = new Map();
  for (const t of tools) {
    const k = classifyTool(t.title, t.status, t.kind);
    if (k === "subagent") {
      if (!subagents.some((s) => s.title === t.title && s.at === t.at)) {
        subagents.push({ id: `sub-${index}-${subagents.length}`, title: clip(t.title, 46), detail: t.output ?? "", status: t.status === "failed" ? "error" : t.status === "running" ? "working" : "done", at: t.at ?? 0 });
      }
      continue;
    }
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(t);
  }
  // In the order they first came: the arrows say so.
  for (const [k, items] of buckets) groups.push(summarizeGroup(k, items));
  if (raw.plan?.length) {
    groups.push({
      kind: "plan",
      label: `Plan ${raw.plan.filter((p) => p.status === "completed" || p.status === "done").length}/${raw.plan.length}`,
      subtitle: clip(raw.plan.map((p) => p.text).join(" · "), 48),
      status: raw.plan.every((p) => p.status === "completed" || p.status === "done") || !going ? "done" : "working",
      count: raw.plan.length,
      items: raw.plan.map((p) => ({ title: `[${p.status ?? "pending"}] ${p.text}`, status: p.status ?? "pending", output: "" })),
    });
  }
  // A command that failed on the way is part of the work: only a turn that itself broke off is an error.
  const working = going, status = raw.error ? "error" : working ? "working" : result || tools.length ? "done" : "waiting";
  return {
    index,
    at: raw.at ?? 0,
    till: going ? 0 : raw.till ?? 0, // the last it did, when that is known
    prompt,
    fullPrompt,
    groups,
    subagents,
    result: result || (working ? "Not finished yet" : ""),
    fullResult,
    error: raw.error ?? null,
    status,
  };
}

/** Converts Tern chat bridge `entries` into turn records. */
export function fromChatEntries(entries = [], head = null) {
  const turns = [];
  let cur = null;
  const push = () => { if (cur) turns.push(finalizeTurn(cur, turns.length)); cur = null; };
  for (const e of entries) {
    if (e.kind === "user") {
      push();
      cur = { prompt: e.text, at: e.at ?? 0, tools: [], subagents: [], plan: [], result: "", error: null, state: null };
    } else {
      if (!cur) cur = { prompt: "Session start", at: e.at ?? 0, tools: [], subagents: [], plan: [], result: "", error: null, state: null };
      cur.till = Math.max(cur.till ?? 0, e.at ?? 0);
      if (e.kind === "assistant" && e.text) cur.result = e.text;
      else if (e.kind === "tool") {
        cur.tools.push({
          title: e.title ?? "tool",
          kind: e.tool ?? null,
          status: e.status ?? "done",
          output: e.output ?? "",
          diffs: e.diffs ?? [],
          at: e.at ?? 0,
        });
      } else if (e.kind === "plan" && Array.isArray(e.items)) cur.plan = e.items;
      else if (e.kind === "agent") cur.subagents.push({ id: `sub-${turns.length}-${e.agent}`, title: clip(e.name || "Agent", 46), detail: e.last ?? "", status: e.state === "failed" ? "error" : e.state === "running" ? "working" : "done", at: e.at ?? 0 });
      else if (e.kind === "end" && e.reason === "cancelled") cur.result ||= "Stopped";
      else if (e.kind === "end" && e.reason && e.reason !== "end_turn") cur.error = `Ended: ${e.reason}`;
      else if (e.kind === "note" && e.tone === "error") cur.error = e.text ?? "";
      else if (e.kind === "note" && !cur.result) cur.result = e.text ?? "";
    }
  }
  if (cur) {
    if (["working", "needs"].includes(head?.state)) cur.state = "working";
    push();
  }
  return turns;
}

// What stands in a log as the person's, and isn't: what the program, a hook or another agent put there.
const INSERTED = /^\s*(?:<[a-z_-]+[ >]|# AGENTS\.md|\[Request interrupted)/i;
const partsText = (x) => (typeof x === "string" ? x : Array.isArray(x) ? x.map((c) => c?.text ?? "").filter(Boolean).join("\n") : "");

/** Converts Claude Code or Codex JSONL session logs into turn records. `working`: its agent is at the last turn. */
export function fromJsonl(text, agent = "claude", { working = false } = {}) {
  if (!text) return [];
  const turns = [];
  let cur = null;
  const toolById = new Map();
  const start = (prompt, at) => {
    if (cur) turns.push(finalizeTurn(cur, turns.length));
    cur = { prompt, at: at || 0, tools: [], subagents: [], plan: [], result: "", error: null };
  };
  // Codex tells it twice, in some versions.
  const ask = (text, at) => { const said = text.trim(); if (said && !INSERTED.test(said) && !(cur?.prompt === said && !cur.tools.length && !cur.result)) start(said, at); };
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    const at = Date.parse(row.timestamp ?? "") || 0;
    if (agent === "codex" || row.type === "response_item" || row.type === "event_msg") {
      const p = row.payload ?? row;
      if (p.type === "user_message" && p.message) ask(p.message, at);
      else if (p.type === "message" && p.role === "user") ask(partsText(p.content), at);
      else if (p.type === "message" && p.role === "assistant" && partsText(p.content)) { if (!cur) start("Session start", at); cur.result = partsText(p.content); cur.till = at; }
      else if (p.type === "agent_message" && p.message) { if (!cur) start("Session start", at); cur.result = p.message; cur.till = at; }
      else if (p.type === "function_call" || p.type === "custom_tool_call") {
        if (!cur) start("Session start", at);
        const title = p.name ? `${p.name}${(p.arguments ?? p.input) ? `: ${clip(typeof (p.arguments ?? p.input) === "string" ? p.arguments ?? p.input : JSON.stringify(p.arguments ?? p.input), 60)}` : ""}` : "tool";
        const t = { title, status: "running", output: "", diffs: [], at };
        cur.tools.push(t);
        if (p.call_id) toolById.set(p.call_id, t);
      } else if (p.type === "function_call_output" || p.type === "custom_tool_call_output") {
        const t = toolById.get(p.call_id);
        if (t) {
          const out = partsText(p.output) || JSON.stringify(p.output ?? "");
          t.output = out.slice(0, 2000);
          if (cur && at) cur.till = at;
          t.status = /(?:exit(?:ed with)? code:?|"exit_code":) ?[1-9]|^Script failed/i.test(out.slice(0, 300)) ? "failed" : "done";
        }
      }
      continue;
    }
    // Claude Code JSONL shape
    if (row.isSidechain) continue;
    if (row.type === "attachment") { const a = row.attachment; if (a?.type === "queued_command" && a.origin?.kind === "human") ask(partsText(a.prompt), at); continue; }
    const theirs = !row.isMeta && !row.isCompactSummary && (!row.origin?.kind || row.origin.kind === "human");
    const msg = row.message;
    if (!msg || !["user", "assistant"].includes(row.type)) continue;
    const content = msg.content;
    if (row.type === "user") {
      if (typeof content === "string") { if (theirs) ask(content, at); }
      else if (Array.isArray(content)) {
        const texts = [];
        for (const block of content) {
          if (block?.type === "text" && block.text?.trim()) texts.push(block.text.trim());
          else if (block?.type === "tool_result") {
            const t = toolById.get(block.tool_use_id);
            const rawOut = typeof block.content === "string" ? block.content : Array.isArray(block.content) ? block.content.map((c) => c.text ?? "").join("\n") : "";
            if (t) {
              t.output = rawOut.slice(0, 2000);
              t.status = block.is_error ? "failed" : "done";
              if (cur && at) cur.till = at;
            }
          }
        }
        if (texts.length && theirs) ask(texts.join("\n"), at);
      }
    } else {
      if (!cur) start("Session start", at);
      cur.till = at;
      if (typeof content === "string" && content.trim()) cur.result = content;
      else if (Array.isArray(content)) {
        for (const block of content) {
          if (block?.type === "text" && block.text?.trim()) cur.result = block.text.trim();
          else if (block?.type === "tool_use") {
            const name = block.name ?? "tool";
            const input = block.input ?? {};
            const hint = input.file_path ?? input.path ?? input.description ?? input.command ?? input.pattern ?? input.query ?? input.prompt ?? "";
            const title = hint ? `${name}: ${clip(hint, 200)}` : name;
            const t = { title, status: "running", output: "", diffs: [], at };
            cur.tools.push(t);
            if (block.id) toolById.set(block.id, t);
          }
        }
      }
    }
  }
  if (cur) turns.push(finalizeTurn({ ...cur, state: working ? "working" : null }, turns.length));
  return turns;
}

/** Fallback when neither chat entries nor JSONL logs are available. */
export function fromScreen(prompts = [], asked = [], result = "", live = "idle") {
  const list = prompts.length ? prompts.map((text, i) => ({ text, at: asked[i]?.at ?? 0 })) : asked.map((x) => ({ text: x.text || "Prompt in terminal", at: x.at ?? 0 }));
  if (!list.length && result) list.push({ text: "Initial task", at: 0 });
  return list.map((p, i) => {
    const last = i === list.length - 1;
    return finalizeTurn({
      prompt: p.text || `Turn ${i + 1}`,
      at: p.at,
      tools: [],
      subagents: [],
      result: last ? result : "",
      state: last && live === "working" ? "working" : null,
    }, i);
  });
}

/** Lays out turn records into positioned nodes and connecting lines. */
export function layoutFlow(turns = [], { width = 760 } = {}) {
  const nodes = [], lines = [];
  const padX = 12, padY = 8, gapX = 18, rowGap = 12, subGap = 10;
  const promptW = 160, groupW = 100, resultW = 140, nodeH = 48, subH = 36;
  let y = padY, maxX = Math.max(width, 400);

  for (const t of turns) {
    const rowY = y;
    let x = padX;
    const pNode = {
      id: `t${t.index}-prompt`,
      kind: "prompt",
      title: t.prompt,
      subtitle: "",
      full: t.fullPrompt || t.prompt,
      status: t.status === "working" ? "working" : "done",
      items: [],
      diffs: [],
      at: t.at,
      x, y: rowY, w: promptW, h: nodeH,
      turnIndex: t.index,
      branch: false,
    };
    nodes.push(pNode);
    x += promptW + gapX;
    let prev = pNode;
    const groupNodes = [];
    for (let i = 0; i < t.groups.length; i++) {
      const g = t.groups[i];
      const gNode = {
        id: `t${t.index}-g${i}-${g.kind}`,
        kind: g.kind,
        title: g.label,
        subtitle: g.subtitle,
        full: "",
        count: g.count,
        status: g.status,
        items: g.items,
        diffs: g.items.flatMap((it) => it.diffs ?? []),
        at: t.at,
        x, y: rowY, w: groupW, h: nodeH,
        turnIndex: t.index,
        branch: false,
      };
      nodes.push(gNode);
      groupNodes.push(gNode);
      lines.push({ from: prev.id, to: gNode.id, state: gNode.status, points: [[prev.x + prev.w, prev.y + prev.h / 2], [gNode.x, gNode.y + gNode.h / 2]] });
      prev = gNode;
      x += groupW + gapX;
    }

    const rNode = {
      id: `t${t.index}-result`,
      kind: t.error ? "error" : "result",
      title: t.error ? "Error" : t.status === "working" ? "Working" : "Result",
      subtitle: t.error || t.result || "It said nothing at the end",
      full: t.fullResult || t.error || t.result || "",
      status: t.status,
      items: [],
      diffs: [],
      at: t.at,
      x, y: rowY, w: Math.max(resultW, Math.min(320, width - padX - x)), h: nodeH,
      turnIndex: t.index,
      branch: false,
    };
    nodes.push(rNode);
    lines.push({ from: prev.id, to: rNode.id, state: rNode.status, points: [[prev.x + prev.w, prev.y + prev.h / 2], [rNode.x, rNode.y + rNode.h / 2]] });
    maxX = Math.max(maxX, x + resultW + padX);

    let nextY = rowY + nodeH;
    // Branch subagents out as parallel child nodes underneath this turn's prompt/tools
    if (t.subagents.length) {
      const anchor = groupNodes[0] ?? pNode;
      const sx = anchor.x + 28;
      let sy = nextY + 14;
      for (let i = 0; i < t.subagents.length; i++) {
        const s = t.subagents[i];
        const sNode = {
          id: s.id ?? `t${t.index}-sub${i}`,
          kind: "subagent",
          title: s.title,
          subtitle: s.status === "working" ? "Running subagent" : s.status === "error" ? "Failed" : "Subagent done",
          full: s.detail ?? "",
          status: s.status,
          items: s.detail ? [{ title: s.title, status: s.status, output: s.detail }] : [],
          diffs: [],
          at: s.at ?? t.at,
          x: sx, y: sy, w: Math.max(190, groupW + 60), h: subH,
          turnIndex: t.index,
          branch: true,
        };
        nodes.push(sNode);
        const ax = anchor.x + 12;
        lines.push({ from: anchor.id, to: sNode.id, state: sNode.status, branch: true, points: [[ax, anchor.y + anchor.h], [ax, sNode.y + sNode.h / 2], [sNode.x, sNode.y + sNode.h / 2]] });
        maxX = Math.max(maxX, sx + sNode.w + padX);
        sy += subH + subGap;
      }
      nextY = sy - subGap;
    }
    y = nextY + rowGap;
  }

  return { nodes, lines, width: maxX, height: y - rowGap + padY };
}
