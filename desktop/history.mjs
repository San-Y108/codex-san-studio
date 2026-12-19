import {readRolloutLines} from './rollout-lines.mjs';
import { createReadStream } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { pipeline } from 'node:stream/promises';
import * as zlib from 'node:zlib';
import path from 'node:path';

export const defaultHome = () => process.env.CODEX_HOME || path.join(homedir(), '.codex');
export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const fields = ['input_tokens', 'cached_input_tokens', 'output_tokens', 'reasoning_output_tokens', 'total_tokens'];
const zero = () => Object.fromEntries(fields.map(k => [k, 0]));
function usage(value) {
  if (!value || !Number.isSafeInteger(value.total_tokens) || value.total_tokens < 0) return null;
  return Object.fromEntries(fields.map(k => [k, Number.isSafeInteger(value[k]) && value[k] >= 0 ? value[k] : 0]));
}
function add(target, value) {
  for (const k of fields) target[k] += value[k];
}
export function localDay(date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

async function* files(dir, issues) {
  let entries;
  try {
    if (!(await lstat(dir)).isDirectory()) return;
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code !== 'ENOENT') issues.unreadable++;
    return;
  }
  for (const entry of entries) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(file, issues);
    if (entry.isFile() && entry.name.startsWith('rollout-') && entry.name.endsWith('.jsonl')) yield file;
  }
  // Prefer the plain file when both versions of a rollout are present.
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.startsWith('rollout-') || !entry.name.endsWith('.jsonl.zst')) continue;
    if (zlib.createZstdDecompress) yield path.join(dir, entry.name);
    else issues.unsupported++;
  }
}

async function lines(file, visit, issues, optional = false) {
  const source = createReadStream(file, {highWaterMark:256*1024});
  const decoder = file.endsWith('.jsonl.zst') ? zlib.createZstdDecompress({chunkSize:256*1024}) : null;
  const stream = decoder ?? source;
  const decompression = decoder ? pipeline(source, decoder).catch(err => err) : null;
  try {
    // JSONL has LF record separators. U+2028/2029 may be inside a valid JSON string.
    const parseLine=line=>{
      if (!line.trim()) return;
      let row;
      try { row = JSON.parse(line); }
      catch { issues.invalidLines++; return; }
      if (row && typeof row === 'object') visit(row);
    };
    await readRolloutLines(stream, parseLine);
    const error = await decompression;
    if (error) throw error;
  } catch (err) {
    if (!optional || err.code !== 'ENOENT') issues.unreadable++;
  } finally {
    stream.destroy();
    decoder?.destroy();
    source.destroy();
  }
}

function windowInfo(window) {
  if (!window || !Number.isFinite(window.used_percent)) return null;
  return { used: window.used_percent, minutes: window.window_minutes ?? null, resetsAt: window.resets_at ?? null };
}

// Search only visible user/assistant messages. Tool output and instructions can be large and private.
function messageText(row) {
  const p = row.payload;
  if (row.type === 'response_item' && p.type === 'message' && ['user', 'assistant'].includes(p.role))
    return Array.isArray(p.content) ? p.content.map(c => typeof c?.text === 'string' ? c.text : '').join(' ') : '';
  if (row.type === 'event_msg' && ['user_message', 'agent_message'].includes(p.type))
    return typeof p.message === 'string' ? p.message : '';
  return '';
}

// Only expose known, generic labels. Extension names, call ids, arguments and
// tool output must never be copied to the Studio telemetry payload.
const toolTypes = new Map([
  ['function_call', 'tool'], ['custom_tool_call', 'tool'], ['local_shell_call', 'shell'],
  ['web_search_call', 'web_search'], ['tool_search_call', 'tool_search'],
  ['image_generation_call', 'image_generation'], ['computer_call', 'computer'],
  ['code_interpreter_call', 'code_interpreter'], ['file_search_call', 'file_search'],
  ['mcp_call', 'mcp']
]);
const safeTools = new Set([
  'exec_command', 'write_stdin', 'apply_patch', 'view_image', 'shell', 'shell_command',
  'web_search', 'web_run', 'read_file', 'tool_search', 'image_generation', 'update_plan', 'request_user_input',
  'spawn_agent', 'send_input', 'wait_agent', 'close_agent', 'resume_agent',
  'list_mcp_resources', 'list_mcp_resource_templates', 'read_mcp_resource'
]);

function studioReader() {
  const stats = { context:null, turns:0, tools:0, turnTools:0, lastTool:'', startedAt:0,
    lastTurn:null, at:0, model:'' };
  const seenCalls = new Set();
  const seenTurns = new Set();
  const startedTurns = new Set();
  let active = null;
  function record(type, p, at) {
    const turnId = typeof p.turn_id === 'string' && p.turn_id ? p.turn_id : null;
    const event = type === 'event_msg' ? p.type : null;
    if (event === 'task_started' || event === 'turn_started') {
      if (turnId && startedTurns.has(turnId)) return;
      if (!turnId || !seenTurns.has(turnId)) stats.turns++;
      if (turnId) {
        startedTurns.add(turnId);
        seenTurns.add(turnId);
      }
      stats.turnTools = 0;
      const start = Number.isSafeInteger(p.started_at) ? p.started_at * 1000 : 0;
      stats.startedAt = start > 0 && start <= at ? start : at;
      active = { id:turnId, output:null };
    } else if (event === 'task_complete' || event === 'turn_complete' ||
               event === 'turn_aborted' || event === 'task_aborted') {
      if (turnId && active?.id && turnId !== active.id) return;
      if (event === 'task_complete' || event === 'turn_complete') {
        const durationMs = Number.isSafeInteger(p.duration_ms) && p.duration_ms > 0 ? p.duration_ms : null;
        const first = p.time_to_first_token_ms;
        const ttftMs = Number.isSafeInteger(first) && first >= 0 && (durationMs === null || first <= durationMs) ? first : null;
        stats.lastTurn = { at, durationMs, ttftMs, output:active?.output ?? null };
        if (p.error) stats.context = null;
      } else {
        stats.context = null;
      }
      active = null;
      stats.startedAt = stats.turnTools = 0;
    } else if (type === 'turn_context' || type === 'token_usage_record') {
      // Older rollouts may lack explicit start events. Count identified turns
      // without inventing a start time or assuming those turns are still active.
      if (turnId && !seenTurns.has(turnId)) {
        seenTurns.add(turnId);
        if (active && !active.id) active.id = turnId;
        else stats.turns++;
      }
      if (p.model && typeof p.model === 'string') stats.model = p.model;
      const output = p.turn_token_usage?.output_tokens;
      if (active && turnId && active.id === turnId && Number.isSafeInteger(output) && output >= 0)
        active.output = output;
    } else if (type === 'response_item' && toolTypes.has(p.type)) {
      const key = p.call_id || p.id;
      if (key && seenCalls.has(key)) return;
      if (key) seenCalls.add(key);
      stats.tools++;
      if (active) stats.turnTools++;
      const name = typeof p.name === 'string' ? p.name.replace(/^(?:functions|web|collaboration)\./, '') : '';
      stats.lastTool = safeTools.has(name) ? name : name.startsWith('mcp__') ? 'mcp' : toolTypes.get(p.type);
    } else if (event === 'token_count') {
      const used = p.info?.last_token_usage?.total_tokens;
      const size = p.info?.model_context_window;
      if (Number.isSafeInteger(used) && used >= 0 && at >= (stats.context?.at ?? 0))
        stats.context = { used, window:Number.isSafeInteger(size) && size > 0 ? size : null, at };
    } else if (event === 'context_compacted' || type === 'compacted' || event === 'context_window_exceeded') {
      stats.context = null;
    } else if (!active || !(type === 'response_item' ||
        event === 'agent_message' || event === 'agent_reasoning' || event === 'exec_command_end')) return;
    stats.at = Math.max(at, stats.at);
  }
  return { stats, record };
}

async function readUsageFile(file, fileId, needle, now) {
  const reader = studioReader();
  const s = { model:'', project:'', updatedAt:null, lastContext:null, studio:reader.stats };
  let metaAt = 0, hasFuture = false;
  const issues = { invalidLines:0, unreadable:0 };
  let meta = false, fork = false, match = false, modern = false, legacyForkSkipped = false;
  const previous = zero();
  const records = [];
  const samples = new Map();
  await lines(file, row => {
    const p = row.payload;
    if (!p || typeof p !== 'object') return;
    if (row.type === 'session_meta' && p.id === fileId) {
      meta = true;
      metaAt = Date.parse(row.timestamp) || 0;
      const parent = p.source?.subagent?.thread_spawn?.parent_thread_id;
      s.parentThreadId = typeof parent === 'string' && uuid.test(parent) && parent !== fileId ? parent : null;
      fork = Boolean(p.forked_from_id || p.forked_from_thread_id);
      s.project = typeof p.cwd === 'string' ? p.cwd : '';
    }
    if (!meta) return;
    const time = Date.parse(row.timestamp);
    if (!Number.isFinite(time)) return;
    if (time > +now) hasFuture = true;
    else if ((!fork || time >= metaAt) && (!p.thread_id || p.thread_id === fileId))
      reader.record(row.type, p, time);
    if (!s.updatedAt || time > Date.parse(s.updatedAt)) s.updatedAt = row.timestamp;
    if (needle && !match) match = messageText(row).toLocaleLowerCase().includes(needle);
    if (row.type === 'turn_context' && typeof p.model === 'string') s.model = p.model;
    if (row.type === 'token_usage_record') {
      const u = usage(p.usage);
      if (!u || p.thread_id !== fileId || typeof p.response_id !== 'string' || !p.response_id) return;
      modern = true;
      records.push({ time, u, responseId: p.response_id, model: typeof p.model === 'string' ? p.model : s.model });
      return;
    }
    if (row.type !== 'event_msg' || p.type !== 'token_count') return;
    const lim = p.rate_limits;
    if (lim && time <= now.getTime() && (windowInfo(lim.primary) || windowInfo(lim.secondary))) {
      const sample = { at: row.timestamp, limitId: lim.limit_id ?? null,
        primary: windowInfo(lim.primary), secondary: windowInfo(lim.secondary) };
      const key = sample.limitId || 'codex';
      if (!samples.has(key) || time > Date.parse(samples.get(key).at)) samples.set(key, sample);
    }
    const last = usage(p.info?.last_token_usage);
    if (last) s.lastContext = { lastTokens: last.total_tokens, window: p.info.model_context_window ?? null };
    const cumulative = usage(p.info?.total_token_usage);
    if (!cumulative || modern) return;
    if (fork) { legacyForkSkipped = true; return; }
    // Replayed cumulative snapshots and counter regressions must not create extra usage.
    const delta = zero();
    for (const k of fields) {
      delta[k] = Math.max(0, cumulative[k] - previous[k]);
      previous[k] = Math.max(previous[k], cumulative[k]);
    }
    if (delta.total_tokens > 0) records.push({ time, u: delta, model: s.model, legacy: true });
  }, issues);
  return { session:s, records, samples, meta, match, legacyForkSkipped, issues, hasFuture };
}

export async function scan({ home = defaultHome(), homes = [home], query = '', days = 0, now = new Date(), onUsage, onQuota, cache } = {}) {
  const issues = { invalidLines: 0, unreadable: 0, unsupported: 0, legacyForks: 0 };
  const titles = new Map();
  const sources = [...new Set(homes.map(dir => path.resolve(dir)))];
  for (const source of sources.toReversed()) {
    await lines(path.join(source, 'session_index.jsonl'), e => {
      if (uuid.test(e.id) && typeof e.thread_name === 'string') titles.set(e.id, e.thread_name);
    }, issues, true);
  }
  const sessions = new Map();
  const daily = new Map();
  const totals = zero();
  const cutoff = new Date(now);
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - Math.max(0, days - 1));
  const visited = new Set();
  const seenResponses = new Set();
  const needle = query.toLocaleLowerCase();
  let quota = null;
  for (const { source, folder } of sources.flatMap(source =>
    ['sessions', 'archived_sessions'].map(folder => ({ source, folder })))) {
    for await (const file of files(path.join(source, folder), issues)) {
      const fileId = path.basename(file).replace(/\.jsonl(?:\.zst)?$/, '').slice(-36);
      if (!uuid.test(fileId)) { issues.unsupported++; continue; }
      if (sessions.has(fileId)) continue;
      let parsed;
      let signature;
      if (cache && !needle) {
        try {
          const stat = await lstat(file);
          signature = [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join('/');
          visited.add(file);
          const entry = cache.get(file);
          if (entry?.signature === signature) parsed = entry.parsed;
        } catch { issues.unreadable++; continue; }
      }
      if (!parsed) {
        parsed = await readUsageFile(file,fileId,needle,now);
        if (signature && !parsed.issues.unreadable && !parsed.hasFuture) cache.set(file,{ signature, parsed });
      }
      const { meta, match, records, legacyForkSkipped } = parsed;
      issues.invalidLines += parsed.issues.invalidLines;
      issues.unreadable += parsed.issues.unreadable;
      const s = { ...parsed.session, id:fileId, title:titles.get(fileId) || '',
        archive:folder === 'archived_sessions', responses:0, usage:zero() };
      for (const sample of parsed.samples.values()) {
        onQuota?.(sample);
        if (!quota || Date.parse(sample.at) > Date.parse(quota.at)) quota = sample;
      }
      if (!meta) { issues.unsupported++; continue; }
      if (legacyForkSkipped) issues.legacyForks++;
      if (!s.title) s.title = path.basename(s.project) || s.id;
      s.match = !needle || match || [s.id, s.title, s.project, s.model].some(v => v.toLocaleLowerCase().includes(needle));
      for (const record of records) {
        if (record.responseId) {
          if (seenResponses.has(record.responseId)) continue;
          seenResponses.add(record.responseId);
        }
        if (days && record.time < cutoff.getTime()) continue;
        onUsage?.(record, s);
        add(s.usage, record.u);
        if (!record.legacy) s.responses++;
        add(totals, record.u);
        const day = localDay(new Date(record.time));
        daily.set(day, (daily.get(day) ?? 0) + record.u.total_tokens);
      }
      sessions.set(fileId, s);
    }
  }
  if (cache && !needle) for (const file of cache.keys()) if (!visited.has(file)) cache.delete(file);
  const listed = [...sessions.values()].filter(s => s.match && (!days || Date.parse(s.updatedAt) >= cutoff.getTime()))
    .sort((a,b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  return { generatedAt: now.toISOString(), days, totals, daily: Object.fromEntries([...daily].sort()),
    sessions: listed.map(({ match, ...s }) => s), quota, issues };
}
