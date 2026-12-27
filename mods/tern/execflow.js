// Execution Flow builder: converts a chat's entries, a terminal agent's JSONL log, or fallback
// screen prompts into a turn-grouped visual flow graph with tool groups and subagent branches.
// Pure module — nothing drawn or read from disk here, so it is fast and testable in Node.

const clip = (s, n = 120) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

const GROUP_META = {
  read: { label: "Read", order: 1 },
  search: { label: "Search", order: 2 },
  edit: { label: "Edit", order: 3 },
  shell: { label: "Shell", order: 4 },
  subagent: { label: "Subagent", order: 5 },
  plan: { label: "Plan", order: 6 },
  error: { label: "Error", order: 7 },
  tool: { label: "Tools", order: 8 },
};

/** Classifies a tool call title/name into a clean group bucket. */
export function classifyTool(title, status = "") {
  if (status === "failed" || status === "error") return "error";
  const s = String(title ?? "").toLowerCase();
  if (/(?:^|[\s:./-])(subagent|invoke_subagent|task|agent|swarm|spawn_agent)(?:$|[\s_:./-])/.test(s)) return "subagent";
  if (/(?:^|[\s:./-])(edit|write|patch|create|delete|remove|rename|replace|update|str_replace)(?:$|[\s_:./-])/.test(s)) return "edit";
  if (/(?:^|[\s:./-])(run|exec|bash|shell|cmd|command|powershell|pwsh|terminal|git|npm|node|pytest|cargo)(?:$|[\s_:./-])/.test(s)) return "shell";
  if (/(?:^|[\s:./-])(search|grep|find|glob|rg|web|fetch|browse|lookup)(?:$|[\s_:./-])/.test(s)) return "search";
  if (/(?:^|[\s:./-])(read|view|open|cat|ls|list|inspect|stat)(?:$|[\s_:./-])/.test(s)) return "read";
  return "tool";
}

function summarizeGroup(kind, items) {
  const failed = items.some((i) => i.status === "failed" || i.status === "error");
  const running = items.some((i) => i.status === "running" || i.status === "pending" || i.status === "in_progress");
  const status = failed ? "error" : running ? "working" : "done";
  const meta = GROUP_META[kind] ?? GROUP_META.tool;
  const label = items.length === 1 ? clip(items[0].title, 42) : `${meta.label} (${items.length})`;
  const subtitle = items.length === 1 ? (items[0].status || "") : clip(items.slice(0, 3).map((i) => i.title).join(" · "), 48);
  return { kind, label, subtitle, status, count: items.length, items };
}

function finalizeTurn(raw, index) {
  const prompt = clip(raw.prompt || "(No prompt text)", 80);
  const fullPrompt = String(raw.prompt ?? "").trim();
  const result = clip(raw.result || "", 80);
  const fullResult = String(raw.result ?? "").trim();
  const tools = raw.tools ?? [];
  const subagents = raw.subagents ?? [];
  const groups = [];
  const buckets = new Map();
  for (const t of tools) {
    const k = t.group ?? classifyTool(t.title, t.status);
    if (k === "subagent") {
      if (!subagents.some((s) => s.title === t.title && s.at === t.at)) {
        subagents.push({ id: `sub-${index}-${subagents.length}`, title: clip(t.title, 46), detail: t.output ?? "", status: t.status === "failed" || t.status === "error" ? "error" : t.status === "running" || t.status === "pending" ? "working" : "done", at: t.at ?? 0 });
      }
      continue;
    }
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(t);
  }
  const ordered = [...buckets.entries()].sort(([a], [b]) => (GROUP_META[a]?.order ?? 9) - (GROUP_META[b]?.order ?? 9));
  for (const [k, items] of ordered) groups.push(summarizeGroup(k, items));
  if (raw.plan?.length) {
    groups.push({
      kind: "plan",
      label: `Plan (${raw.plan.filter((p) => p.status === "completed" || p.status === "done").length}/${raw.plan.length})`,
      subtitle: clip(raw.plan.map((p) => p.text).join(" · "), 48),
      status: raw.plan.every((p) => p.status === "completed" || p.status === "done") ? "done" : "working",
      count: raw.plan.length,
      items: raw.plan.map((p) => ({ title: `[${p.status ?? "pending"}] ${p.text}`, status: p.status ?? "pending", output: "" })),
    });
  }
  const hasError = groups.some((g) => g.status === "error") || Boolean(raw.error);
  const working = groups.some((g) => g.status === "working") || subagents.some((s) => s.status === "working") || raw.state === "working";
  const status = hasError ? "error" : working ? "working" : result || tools.length ? "done" : "waiting";
  return {
    index,
    at: raw.at ?? 0,
    prompt,
    fullPrompt,
    groups,
    subagents,
    result: result || (working ? "Working…" : ""),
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
      if (e.kind === "assistant" && e.text) cur.result = e.text;
      else if (e.kind === "tool") {
        cur.tools.push({
          title: e.title ?? "tool",
          status: e.status ?? "done",
          output: e.output ?? "",
          diffs: e.diffs ?? [],
          at: e.at ?? 0,
        });
      } else if (e.kind === "plan" && Array.isArray(e.items)) cur.plan = e.items;
      else if (e.kind === "end" && e.reason && e.reason !== "end_turn") cur.error = `Ended: ${e.reason}`;
      else if (e.kind === "note" && !cur.result) cur.result = e.text ?? "";
    }
  }
  if (cur) {
    if (head?.state === "working") cur.state = "working";
    push();
  }
  return turns;
}

/** Converts Claude Code or Codex JSONL session logs into turn records. */
export function fromJsonl(text, agent = "claude") {
  if (!text) return [];
  const turns = [];
  let cur = null;
  const toolById = new Map();
  const start = (prompt, at) => {
    if (cur) turns.push(finalizeTurn(cur, turns.length));
    cur = { prompt, at: at || 0, tools: [], subagents: [], plan: [], result: "", error: null };
  };
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    const at = Date.parse(row.timestamp ?? "") || 0;
    if (agent === "codex" || row.type === "response_item" || row.type === "event_msg") {
      const p = row.payload ?? row;
      if (p.type === "user_message" && p.message) start(p.message, at);
      else if (p.type === "agent_message" && p.message) { if (!cur) start("Session start", at); cur.result = p.message; }
      else if (p.type === "function_call" || p.type === "custom_tool_call") {
        if (!cur) start("Session start", at);
        const title = p.name ? `${p.name}${p.arguments ? `: ${clip(typeof p.arguments === "string" ? p.arguments : JSON.stringify(p.arguments), 60)}` : ""}` : "tool";
        const t = { title, status: "done", output: "", diffs: [], at };
        cur.tools.push(t);
        if (p.call_id) toolById.set(p.call_id, t);
      } else if (p.type === "function_call_output" || p.type === "custom_tool_call_output") {
        const t = toolById.get(p.call_id);
        if (t) {
          const out = typeof p.output === "string" ? p.output : JSON.stringify(p.output ?? "");
          t.output = out.slice(0, 2000);
          if (/exit code [1-9]|"error"|failed/i.test(out.slice(0, 300))) t.status = "failed";
        }
      }
      continue;
    }
    // Claude Code JSONL shape
    const msg = row.message;
    if (!msg) continue;
    const content = msg.content;
    if (row.type === "user" || msg.role === "user") {
      if (typeof content === "string" && content.trim()) start(content, at);
      else if (Array.isArray(content)) {
        const texts = [];
        for (const block of content) {
          if (block?.type === "text" && block.text?.trim()) texts.push(block.text.trim());
          else if (block?.type === "tool_result") {
            const t = toolById.get(block.tool_use_id);
            const rawOut = typeof block.content === "string" ? block.content : Array.isArray(block.content) ? block.content.map((c) => c.text ?? "").join("\n") : "";
            if (t) {
              t.output = rawOut.slice(0, 2000);
              if (block.is_error) t.status = "failed";
            }
          }
        }
        if (texts.length) start(texts.join("\n"), at);
      }
    } else if (row.type === "assistant" || msg.role === "assistant") {
      if (!cur) start("Session start", at);
      if (typeof content === "string" && content.trim()) cur.result = content;
      else if (Array.isArray(content)) {
        for (const block of content) {
          if (block?.type === "text" && block.text?.trim()) cur.result = block.text.trim();
          else if (block?.type === "tool_use") {
            const name = block.name ?? "tool";
            const input = block.input ?? {};
            const hint = input.file_path ?? input.path ?? input.command ?? input.pattern ?? input.prompt ?? input.description ?? "";
            const title = hint ? `${name}: ${clip(hint, 60)}` : name;
            const t = { title, status: "done", output: "", diffs: [], at };
            cur.tools.push(t);
            if (block.id) toolById.set(block.id, t);
          }
        }
      }
    }
  }
  if (cur) turns.push(finalizeTurn(cur, turns.length));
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
  const padX = 18, padY = 18, gapX = 28, rowGap = 22, subGap = 10;
  const promptW = 190, groupW = 148, resultW = 172, nodeH = 56, subH = 40;
  let y = padY, maxX = Math.max(width, 400);
  const prevEnd = [];

  for (const t of turns) {
    const rowY = y;
    let x = padX;
    const pNode = {
      id: `t${t.index}-prompt`,
      kind: "prompt",
      title: `Turn ${t.index + 1}`,
      subtitle: t.prompt,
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
    if (prevEnd.length) {
      const a = prevEnd.at(-1);
      lines.push({ from: a.id, to: pNode.id, state: a.status === "error" ? "error" : "done", points: [[a.x + a.w, a.y + a.h / 2], [a.x + a.w + 10, a.y + a.h / 2], [a.x + a.w + 10, rowY - rowGap / 2], [pNode.x + 20, rowY - rowGap / 2], [pNode.x + 20, pNode.y]] });
    }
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
      subtitle: t.error || t.result || (t.groups.length ? `${t.groups.reduce((a, g) => a + g.count, 0)} tool calls` : "Completed"),
      full: t.fullResult || t.error || t.result || "",
      status: t.status,
      items: [],
      diffs: [],
      at: t.at,
      x, y: rowY, w: resultW, h: nodeH,
      turnIndex: t.index,
      branch: false,
    };
    nodes.push(rNode);
    lines.push({ from: prev.id, to: rNode.id, state: rNode.status, points: [[prev.x + prev.w, prev.y + prev.h / 2], [rNode.x, rNode.y + rNode.h / 2]] });
    maxX = Math.max(maxX, x + resultW + padX);
    prevEnd.push(rNode);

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

  return { nodes, lines, width: maxX, height: Math.max(160, y + padY) };
}
