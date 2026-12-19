// Streaming, per-thread counters. Never retain a rollout row, a message, tool
// arguments, result content or reasoning. Pairing keys stay inside this closure.
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
const callTypes = new Map([
  ['function_call','tool'], ['custom_tool_call','tool'], ['local_shell_call','shell'],
  ['web_search_call','web_search'], ['tool_search_call','tool_search'], ['file_search_call','file_search'],
  ['image_generation_call','image_generation'], ['computer_call','computer'],
  ['code_interpreter_call','code_interpreter'], ['mcp_call','mcp']
]);
// Hosted tools return a terminal result on the call itself. Function and
// custom calls can have status "completed" before their separate output arrives.
const hostedCalls = new Set(['web_search_call','file_search_call','image_generation_call','code_interpreter_call','mcp_call']);
// One top-level call can complete several actions. Only the event envelope and
// the numeric result metadata are needed here, never the command or its output.
const actionTypes = new Map([
  ['CommandExecution','exec_command'], ['McpToolCall','mcp'], ['ImageView','view_image'],
  ['Extension','extension'], ['FileChange','file_change'], ['WebSearch','web_search'],
  ['ImageGeneration','image_generation'], ['DynamicToolCall','dynamic_tool'],
  ['CollabAgentToolCall','collaboration']
]);
function problem(item) {
  if (['aborted','cancelled','canceled','interrupted'].includes(item.status)) return 'aborted';
  if (['failed','failure','error','declined','denied','rejected','unsupported','blocked'].includes(item.status) ||
      item.is_error === true || item.isError === true || item.success === false || item.ok === false || item.error ||
      (Number.isInteger(item.exit_code) && item.exit_code !== 0)) return 'failed';
  return '';
}
function actionSummary(item, at, turn) {
  const name = actionTypes.get(item?.type);
  if (!name) return null;
  const { status, duration } = item;
  const completed = status == null || status === 'completed' || status === 'success';
  const secs = count(duration?.secs), nanos = count(duration?.nanos);
  const durationMs = secs !== null && nanos !== null && nanos < 1e9
    ? count(secs * 1000 + Math.round(nanos / 1e6)) : count(item.duration_ms);
  return {name, at, status:problem(item) || (completed ? 'completed' : 'unknown'),
    durationMs, turn};
}
// A response can carry a tool error even when the transport completed. Inspect
// only envelope fields, short protocol markers and the command result header.
// Never retain arbitrary text or search the command's stdout for status words.
function outputStatus(p, name, isPlan) {
  const failure = problem(p);
  if (failure) return failure;
  if (p.status === 'incomplete') return 'unknown';
  const command = /^(?:functions\.)?(?:exec_command|shell_command|shell|write_stdin|exec)$/.test(name);
  let value = Object.getOwnPropertyDescriptor(p,'output')?.value;
  if (Array.isArray(value) && value.length === 1 && ['text','input_text','output_text'].includes(value[0]?.type))
    value = value[0].text;
  const header = typeof value === 'string' ? value.slice(0,384).trimStart() : '';
  if (/^(?:error:\s*)?(?:unsupported call:|unknown tool:|tool not found:|command denied by sandbox\b|permission denied\b)/i.test(header)) return 'failed';
  if (isPlan && /^(?:error:|failed\b|denied\b|rejected\b|unsupported\b)/i.test(header)) return 'failed';
  if (command) {
    const exit = header.match(/^(?:Chunk ID:[^\n]{0,100}\n)?(?:Wall time:[^\n]{0,100}\n)?(?:Process exited with code |Exit code:\s*)(-?\d+)(?:\r?\n|$)/i);
    if (exit) return Number(exit[1]) === 0 ? 'completed' : 'failed';
  }
  if ((command || isPlan) && typeof value === 'string' && value.length <= 2048 && header.startsWith('{')) {
    try { value = JSON.parse(value); } catch { /* unstructured output */ }
  }
  const meta = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const nested = problem(meta) || (command && meta.metadata && problem(meta.metadata));
  if (nested) return nested;
  const confirmed = row => row.success === true || row.ok === true || row.exit_code === 0 ||
    ['success','succeeded','completed'].includes(row.status);
  if (confirmed(p) || confirmed(meta) || (command && meta.metadata?.exit_code === 0)) return 'completed';
  if (isPlan && typeof value === 'string' && value.length <= 80 && /^plan updated[.!]?$/i.test(value.trim())) return 'completed';
  return 'returned';
}
const names = new Set((
  'exec wait exec_command write_stdin shell_command shell apply_patch view_image read_file write_file ' +
  'open search run web_search web_run tool_search image_generation update_plan request_user_input ' +
  'spawn_agent send_input wait_agent close_agent resume_agent list_agents send_message followup_task ' +
  'interrupt_agent list_mcp_resources list_mcp_resource_templates read_mcp_resource js js_reset ' +
  'request_user_input_async send_message_to_user_async list_agent_models sleep'
).split(' '));
const safeScope = /^(?:functions|web|clock|collaboration|mcp__(?:cua_repl|node_repl|github|codex_app|codex_apps__github))$/;
const unsafe = /(?:sk-|gh[pousr]_|github_pat_|AKIA|Bearer\s|password|api[_-]?key|access[_-]?token|secret|私钥|口令|密钥|密码|[a-zA-Z0-9_-]{40,})/i;
function toolName(p) {
  const name = typeof p.name === 'string' ? p.name : '';
  const ns = typeof p.namespace === 'string' ? p.namespace : '';
  if (ns.startsWith('mcp__') || name.startsWith('mcp__')) {
    return safeScope.test(ns) && names.has(name) ? ns + '.' + name : 'mcp';
  }
  if (!names.has(name)) return callTypes.get(p.type);
  return ns && safeScope.test(ns) ? ns + '.' + name : name;
}
function tokens(u) {
  const total = count(u?.total_tokens);
  if (total == null) return null;
  return { total, input:count(u.input_tokens) ?? 0, cached:count(u.cached_input_tokens) ?? 0,
    output:count(u.output_tokens) ?? 0 };
}
const totals = () => ({total:0,input:0,cached:0,output:0});
const newest = (list, item, limit = 20) => {
  const index = list.findIndex(entry => entry.at <= item.at);
  list.splice(index < 0 ? list.length : index, 0, item);
  if (list.length > limit) list.pop();
};
function publicPlan(steps) {
  if (!Array.isArray(steps)) return [];
  return steps.slice(0,20).flatMap(item => {
    const step = typeof item?.step === 'string' ? item.step.trim() : '';
    if (!step || step.length > 160 || unsafe.test(step) || /[\x00-\x1f`<>$|;&=\\]|https?:\/\/|(?:^|\s)\//.test(step)) return [];
    if (!['pending','in_progress','completed'].includes(item.status)) return [];
    return [{step,status:item.status}];
  });
}
function proposedPlan(p) {
  if (p.type !== 'function_call' || p.name !== 'update_plan' || (p.namespace && p.namespace !== 'functions')) return null;
  let steps = p.plan;
  if (!Array.isArray(steps) && typeof p.arguments === 'string' && p.arguments.length <= 16384) {
    try { steps = JSON.parse(p.arguments)?.plan; } catch { return null; }
  }
  if (!Array.isArray(steps)) return null;
  const safe = publicPlan(steps);
  return steps.length && !safe.length ? null : safe;
}

export function createStudioEvents(id) {
  const responses = new Set(), knownTurns = new Set(), seenCalls = new Set(), pending = new Map();
  const callIds = new WeakMap();
  const toolCounts = new Map(), history = [], recentTools = [], turnHistory = [];
  const recentActions = [];
  const turnToolCounts = new Map();
  const sum = totals(), legacy = totals();
  let active = null, turns = 0, tools = 0, lastTool = '', model = '', at = 0;
  let context = null, lastTurn = null, phase = '', plan = [];
  let planSequence = 0, confirmedPlan = 0;
  let forkAt = 0, matching = true;
  function begin(key, time, startedAt) {
    if (active && key && !active.key) { active.key = key; knownTurns.add(key); }
    if (active && (!key || active.key === key)) {
      if (startedAt && !active.startedAt) active.startedAt = startedAt;
      return;
    }
    if (key && knownTurns.has(key)) return;
    if (key) knownTurns.add(key);
    for (const {tool,issue} of pending.values()) tool.status = issue || 'unknown';
    pending.clear();
    const row = { at:time, turn:++turns, calls:0, tools:0, total:0, output:0, durationMs:null };
    turnToolCounts.clear();
    newest(turnHistory,row);
    active = { key, startedAt, row, cumulativeOutput:null };
    phase = 'working';
    plan = [];
  }
  function finish(p, time, state) {
    if (p.turn_id && active?.key && p.turn_id !== active.key) return;
    if (!active && p.turn_id && knownTurns.has(p.turn_id)) return;
    for (const {tool,issue} of pending.values()) tool.status = issue || (state === 'complete' ? 'unknown' : 'aborted');
    pending.clear();
    const durationMs = count(p.duration_ms);
    if (active) active.row.durationMs = durationMs;
    if (state === 'complete') {
      const first = count(p.time_to_first_token_ms);
      lastTurn = {at:time,durationMs,ttftMs:durationMs != null && first > durationMs ? null : first,
        output:active?.cumulativeOutput ?? (active?.row.calls ? active.row.output : null)};
    } else context = null;
    active = null;
    turnToolCounts.clear();
    phase = state;
  }
  function accept(row) {
    const p = row?.payload, type = row?.type;
    if (!p || typeof p !== 'object') return;
    const time = Date.parse(row.timestamp);
    if (!Number.isFinite(time)) return;
    if (type === 'session_meta') {
      matching = p.id === id;
      if (p.forked_from_id || p.forked_from_thread_id) forkAt = time;
      return;
    }
    if (!matching || time < forkAt || (p.thread_id && p.thread_id !== id)) return;
    const event = type === 'event_msg' ? p.type : null;
    const key = typeof p.turn_id === 'string' && p.turn_id ? p.turn_id : null;
    if (event === 'task_started' || event === 'turn_started') {
      const start = count(p.started_at) * 1000;
      begin(key,time,start > 0 && start <= time ? start : time);
    } else if (event === 'task_complete' || event === 'turn_complete') {
      finish(p,time,p.error ? 'error' : 'complete');
    } else if (event === 'turn_aborted' || event === 'task_aborted') {
      finish(p,time,'aborted');
    } else if (event === 'error' || event === 'context_window_exceeded') {
      finish(p,time,'error');
    } else if (event === 'context_compacted' || type === 'compacted' ||
               (event === 'item_completed' && p.item?.type === 'ContextCompaction')) {
      context = null;
    } else if (event === 'item_completed') {
      const action = actionSummary(p.item,time,active?.row.turn ?? 0);
      if (!action) return;
      newest(recentActions,action);
      // A top-level call can wrap several actions. Only pair explicit IDs,
      // never the most recent tool or the nearest timestamp.
      const callId = p.item.call_id || p.item.id;
      if (callId && ['failed','aborted'].includes(action.status)) {
        const pair = pending.get(callId);
        if (pair) pair.issue = action.status;
        else {
          // The action's final metadata sometimes arrives after the tool reply.
          const prior = recentTools.find(t=>t.turn === action.turn && callIds.get(t) === callId);
          if (prior) prior.status = action.status;
        }
      }
    } else if (type === 'turn_context' || type === 'token_usage_record') {
      if (type === 'token_usage_record' && (p.thread_id !== id || !p.response_id ||
          responses.has(p.response_id) || count(p.usage?.total_tokens) == null)) return;
      if (key) begin(key,time,0);
      if (typeof p.model === 'string' && /^[\w.-]{1,100}$/.test(p.model) && !unsafe.test(p.model)) model = p.model;
      if (type === 'token_usage_record') {
        const u = tokens(p.usage);
        responses.add(p.response_id);
        for (const field of Object.keys(sum)) sum[field] += u[field];
        newest(history,{at:time,...u,model},12);
        if (active && (!key || key === active.key)) {
          active.row.calls++;
          active.row.total += u.total;
          active.row.output += u.output;
          active.cumulativeOutput = count(p.turn_token_usage?.output_tokens);
        }
      }
    } else if (event === 'token_count') {
      const last = tokens(p.info?.last_token_usage), size = count(p.info?.model_context_window);
      if (last && time >= (context?.at ?? 0)) context = { used:last.total, window:size || null,
        at:time,cached:last.cached,input:last.input,output:last.output };
      if (!responses.size && !forkAt) {
        const cumulative = tokens(p.info?.total_token_usage);
        if (cumulative) for (const field of Object.keys(legacy)) legacy[field] = Math.max(legacy[field],cumulative[field]);
      }
    } else if (type === 'response_item' && callTypes.has(p.type)) {
      const callId = p.call_id || p.id;
      const hosted = hostedCalls.has(p.type) || (p.type === 'tool_search_call' && p.execution === 'server');
      const terminal = problem(p) || (p.status === 'incomplete' ? 'unknown'
        : hosted && ['completed','success'].includes(p.status) ? 'completed' : '');
      if (callId && seenCalls.has(callId)) {
        // Streaming hosts may emit a running and then a final call with the same id.
        const pair = pending.get(callId);
        if (!pair || !terminal) return;
        const {tool,issue} = pair;
        pending.delete(callId);
        tool.status = issue || terminal;
        tool.doneAt = time;
        tool.durationMs = count(p.duration_ms) ?? (time >= tool.at ? time - tool.at : null);
        phase = pending.size ? 'tool' : 'working';
        at = Math.max(at,time);
        return;
      }
      if (callId) seenCalls.add(callId);
      lastTool = toolName(p);
      tools++;
      toolCounts.set(lastTool,(toolCounts.get(lastTool) ?? 0)+1);
      if (active) {
        active.row.tools++;
        turnToolCounts.set(lastTool,(turnToolCounts.get(lastTool) ?? 0)+1);
      }
      const tool = {at:time,name:lastTool,doneAt:null,durationMs:null,status:'running',turn:active?.row.turn ?? 0};
      if (callId) callIds.set(tool,callId);
      if (terminal) {
        tool.status = terminal;
        tool.durationMs = count(p.duration_ms);
      } else if (callId) {
        // Keep proposed steps out of snapshots until the paired call succeeds.
        const proposal = proposedPlan(p);
        pending.set(callId,{tool,proposal,order:proposal ? ++planSequence : 0});
      } else tool.status = 'unknown';
      newest(recentTools,tool);
      phase = pending.size ? 'tool' : 'working';
    } else if (type === 'response_item' && /_call_output$/.test(p.type)) {
      const callId = p.call_id || p.id, pair = pending.get(callId);
      if (!pair) return;
      pending.delete(callId);
      const {tool,proposal,order} = pair;
      tool.doneAt = time;
      tool.durationMs = time >= tool.at ? time - tool.at : null;
      tool.status = pair.issue || outputStatus(p,tool.name,proposal !== null);
      if (proposal && tool.status === 'completed' && order > confirmedPlan) {
        confirmedPlan = order;
        plan = proposal;
      }
      phase = pending.size ? 'tool' : 'working';
    } else if (event === 'update_plan') {
      if (problem(p) || !Array.isArray(p.plan) || (key && active?.key && key !== active.key)) return;
      confirmedPlan = ++planSequence;
      plan = publicPlan(p.plan);
    } else if (active && type === 'response_item' && (p.type === 'reasoning' || p.type === 'message')) {
      phase = pending.size ? 'tool' : p.type === 'reasoning' ? 'thinking' : 'working';
    } else return;
    at = Math.max(at,time);
  }
  function snapshot() {
    return structuredClone({ ...(responses.size ? sum : legacy), turns,calls:responses.size,tools,model,at,context,
      startedAt:active?.startedAt ?? 0, turnTools:active?.row.tools ?? 0, lastTool,lastTurn,
      history,recentTools,recentActions,toolCounts:Object.fromEntries(toolCounts),turnToolCounts:Object.fromEntries(turnToolCounts),
      turnHistory,phase,plan });
  }
  return {accept,snapshot};
}
