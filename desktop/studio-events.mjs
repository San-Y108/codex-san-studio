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
function actionSummary(item, at, turn) {
  const name = actionTypes.get(item?.type);
  if (!name) return null;
  const { status, duration } = item;
  const failed = status === 'failed' || status === 'error' ||
    (name === 'exec_command' && Number.isInteger(item.exit_code) && item.exit_code !== 0);
  const aborted = ['aborted','cancelled','canceled','declined'].includes(status);
  const completed = status == null || status === 'completed' || status === 'success';
  const secs = count(duration?.secs), nanos = count(duration?.nanos);
  const durationMs = secs !== null && nanos !== null && nanos < 1e9
    ? count(secs * 1000 + Math.round(nanos / 1e6)) : count(item.duration_ms);
  return {name, at, status:failed ? 'failed' : aborted ? 'aborted' : completed ? 'completed' : 'unknown',
    durationMs, turn};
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

export function createStudioEvents(id) {
  const responses = new Set(), knownTurns = new Set(), seenCalls = new Set(), pending = new Map();
  const toolCounts = new Map(), history = [], recentTools = [], turnHistory = [];
  const recentActions = [];
  const turnToolCounts = new Map();
  const sum = totals(), legacy = totals();
  let active = null, turns = 0, tools = 0, lastTool = '', model = '', at = 0;
  let context = null, lastTurn = null, phase = '', plan = [];
  let forkAt = 0, matching = true;
  function begin(key, time, startedAt) {
    if (active && key && !active.key) { active.key = key; knownTurns.add(key); }
    if (active && (!key || active.key === key)) {
      if (startedAt && !active.startedAt) active.startedAt = startedAt;
      return;
    }
    if (key && knownTurns.has(key)) return;
    if (key) knownTurns.add(key);
    for (const tool of pending.values()) tool.status = 'unknown';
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
    for (const tool of pending.values()) tool.status = state === 'complete' ? 'unknown' : 'aborted';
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
      const terminal = ['failed','error'].includes(p.status) ? 'failed'
        : ['aborted','cancelled','canceled'].includes(p.status) ? 'aborted'
        : p.status === 'incomplete' ? 'unknown'
        : hosted && ['completed','success'].includes(p.status) ? 'completed' : '';
      if (callId && seenCalls.has(callId)) {
        // Streaming hosts may emit a running and then a final call with the same id.
        const tool = pending.get(callId);
        if (!tool || !hosted || !terminal) return;
        pending.delete(callId);
        tool.status = terminal;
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
      if (terminal) {
        tool.status = terminal;
        tool.durationMs = count(p.duration_ms);
      } else if (callId) pending.set(callId,tool);
      else tool.status = 'unknown';
      newest(recentTools,tool);
      // Only structured public plan updates may carry labels. Never inspect
      // arbitrary function arguments, custom input or output text.
      if (p.type === 'function_call' && p.name === 'update_plan' && (!p.namespace || p.namespace === 'functions')) {
        if (Array.isArray(p.plan)) plan = publicPlan(p.plan);
        else if (typeof p.arguments === 'string' && p.arguments.length <= 16384) {
          try { plan = publicPlan(JSON.parse(p.arguments)?.plan); } catch { plan = []; }
        }
      }
      phase = pending.size ? 'tool' : 'working';
    } else if (type === 'response_item' && /_call_output$/.test(p.type)) {
      const callId = p.call_id || p.id, tool = pending.get(callId);
      if (!tool) return;
      pending.delete(callId);
      tool.doneAt = time;
      tool.durationMs = time >= tool.at ? time - tool.at : null;
      tool.status = p.status === 'failed' || p.is_error === true ? 'failed' : 'completed';
      phase = pending.size ? 'tool' : 'working';
    } else if (event === 'update_plan') {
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
