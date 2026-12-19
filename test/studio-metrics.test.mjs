import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildReport } from '../desktop/report.mjs';
import { installLiveQuota } from '../desktop/live-quota.mjs';

const id = '00000000-0000-4000-8000-000000000001';
const next = '00000000-0000-4000-8000-000000000002';
const now = new Date(2026, 11, 5, 12);
const row = (type, payload, delta = 0) => JSON.stringify({ type, payload, timestamp:new Date(+now + delta) });
const event = (type, extra = {}, delta) => row('event_msg', { type, ...extra }, delta);
const call = (name, call_id, delta) => row('response_item', {
  type:'function_call', name, call_id, arguments:'SECRET'
}, delta);
const usage = { input_tokens:80, cached_input_tokens:50, output_tokens:20, total_tokens:100 };
const record = (response_id, delta = 0, thread_id = id) => row('token_usage_record',
  { response_id, thread_id, turn_id:'a', model:'model1', usage, turn_token_usage:usage }, delta);
async function fixture(t) {
  const home = await mkdtemp(path.join(tmpdir(), 'studio-fixture-'));
  t.after(() => rm(home, { recursive:true, force:true }));
  const cache = new Map();
  return {
    async write(thread, rows, archived = false, meta = {}) {
      const folder = path.join(home, archived ? 'archived_sessions' : 'sessions');
      await mkdir(folder, {recursive:true});
      await writeFile(path.join(folder, 'rollout-' + thread + '.jsonl'),
        [row('session_meta', { id:thread, cwd:'/SECRET', ...meta }, -2000), ...rows].join('\n'));
    },
    async read(time = now) { return (await buildReport({ home, now:time, cache })).studio; }
  };
}

test('Studio reports include only numeric counters and safe names, with fresh active-turn state', async t => {
  const f = await fixture(t);
  await f.write(id, [
    event('task_started', { turn_id:'a' }, -1500),
    row('turn_context', { turn_id:'a', model:'model1' }, -1490),
    call('exec_command', 'c1', -1480), call('exec_command', 'c1', -1470),
    row('response_item', {type:'function_call_output', call_id:'c1', output:'SECRET'}, -1460),
    record('r1', -1300), record('r1', -1290),
    event('token_count', { info:{ last_token_usage:usage, model_context_window:2000 } }, -1280),
    event('task_complete', { turn_id:'a', duration_ms:400, time_to_first_token_ms:110, last_agent_message:'SECRET' }, -1100),
    event('turn_started', { turn_id:'b' }, -800),
    call('mcp__SECRET', 'c2', -650), call('SECRET', 'c3', -540),
    event('turn_aborted', { turn_id:'a' }, -450), event('turn_complete', { turn_id:'b' }, 500)
  ]);
  const report = await f.read();
  assert.doesNotMatch(JSON.stringify(report), /SECRET/);
  const item = report.threads[id];
  assert.deepEqual(item.context, { used:100, window:2000, at:+now-1280 });
  assert.deepEqual(item.lastTurn, { at:+now-1100, output:20, durationMs:400, ttftMs:110 });
  assert.deepEqual([item.tools,item.turns,item.turnTools,item.lastTool,item.startedAt], [3,2,2,'tool',+now-800]);
  assert.deepEqual([item.total,item.calls,item.input,item.cached,item.output], [100,1,80,50,20]);
  assert.deepEqual(item.history, [{ at:+now-1300, model:'model1', total:100, input:80, cached:50, output:20 }]);
  const done = (await f.read(new Date(+now+600))).threads[id];
  assert.equal(done.startedAt, 0);
  assert.equal(done.turnTools, 0);
  assert.equal(done.lastTurn.durationMs, null);
});

test('Studio day stats include legacy token deltas but only identified requests count as calls', async t => {
  const f = await fixture(t);
  await f.write(id, [record('old', -86400000), ...Array.from({ length:15 }, (_,n) => record('new'+n,-n)),
    record('new2'),record('later',10000)]);
  await f.write(next, [event('token_count', { info:{ total_token_usage:usage } }),
    event('token_count', { info:{ total_token_usage:usage } })], true);
  const report = await f.read();
  assert.deepEqual(report.days, [
    { date:'2026-12-04', sessions:1, calls:1, total:100, models:{ model1:100 } },
    { date:'2026-12-05', sessions:2, calls:15, total:1600, models:{ model1:1500, '未知模型':100 } }
  ]);
  assert.equal(report.threads[id].calls, 16);
  assert.deepEqual(report.threads[id].history.map(r => r.at), Array.from({ length:12 }, (_,i) => +now-i));
  assert.deepEqual(report.threads[next].history, []);
  assert.deepEqual(await f.read(), report);
});

const requestAt = (thread_id, response_id, time, model, tokens = 100) =>
  row('token_usage_record', { thread_id, response_id, model, usage:{ total_tokens:tokens } }, +time - now);

test('Studio ranges use inclusive local days, unique parent sessions and all identified calls', async t => {
  const f = await fixture(t);
  // The seven calendar days span a daylight-saving change in North America.
  const snapshot = new Date(2027, 2, 17, 12);
  const at = (ago, hour = 0) => new Date(2027, 2, 17 - ago, hour);
  const old = id.slice(0,-1) + '3', child = id.slice(0,-1) + '4';
  await f.write(id, [
    requestAt(id, 'a', snapshot, 'fresh'),
    requestAt(id, 'a', snapshot, 'duplicate', 99999),
    requestAt(id, 'b', at(1, 12), 'fresh'),
    requestAt(id, 'first', at(6), 'fresh'),
    requestAt(id, 'outside7', +at(6) - 1, 'month', 1500),
    ...Array.from({ length:4 }, (_,i) => requestAt(id, 'week' + i, at(7, 23), 'fresh')),
    requestAt(id, 'future', +snapshot + 1, 'future', 99999)
  ]);
  await f.write(next, [requestAt(next, 'outside7', snapshot, 'duplicate', 99999),
    requestAt(next, 'first30', at(29), 'month')], true);
  await f.write(old, [requestAt(old, 'outside30', +at(29) - 1, 'archive', 3000),
    ...Array.from({ length:7 }, (_,i) => requestAt(old, 'old' + i, at(32, 3), 'archive'))], true);
  await f.write(child, [requestAt(child, 'x', at(1), 'agent', 500), requestAt(child, 'y', at(2), 'agent', 500)],
    false, {source:{subagent:{thread_spawn:{parent_thread_id:id}}}});
  const data = await f.read(snapshot);
  assert.deepEqual(data.ranges, {
    0:{sessions:3, peakHour:3, model:'archive'},
    7:{sessions:1, peakHour:0, model:'agent'},
    30:{sessions:2, peakHour:23, model:'month'}
  });
  // Existing day totals retain the subagent and the cross-file duplicate is filtered.
  assert.equal(data.days.find(day => day.date === '2027-03-16').sessions, 2);
  assert.equal(data.days.reduce((sum,day) => sum + day.calls, 0), 19);
  assert.deepEqual((await f.read(snapshot)).ranges, data.ranges);
});

test('Studio model ties use request counts then names, tied peak hours prefer the earliest', async t => {
  const f = await fixture(t);
  const at = hour => new Date(2026, 11, 5, hour);
  await f.write(id, [
    requestAt(id,'a',at(4),'aaa-single',1000),
    requestAt(id,'b',at(8),'zeta',500), requestAt(id,'c',at(8),'zeta',500),
    requestAt(id,'d',at(4),'alpha',500), requestAt(id,'e',at(6),'alpha',500)
  ]);
  assert.deepEqual((await f.read()).ranges[7], { sessions:1, peakHour:4, model:'alpha' });
});

test('Studio ranges never invent a peak or model for missing data or expose thread identifiers', async t => {
  const f = await fixture(t);
  const empty = { sessions:0, peakHour:null, model:null };
  assert.deepEqual((await f.read()).ranges, { 0:empty, 7:empty, 30:empty });
  await f.write(id, [event('token_count', { info:{ total_token_usage:usage } })]);
  assert.deepEqual((await f.read()).ranges[0], { sessions:1, peakHour:null, model:null });
  await f.write(next, [requestAt(next,'a',now,undefined), requestAt(next,'b',now,id),
    requestAt(next,'c',now,'unsafe/model')]);
  const ranges = (await f.read()).ranges;
  assert.deepEqual(ranges[30], { sessions:2, peakHour:12, model:null });
  assert(!JSON.stringify(ranges).includes(id));
  assert(!JSON.stringify(ranges).includes(next));
});

test('Studio ignores inherited fork events and resets after context compaction or cancellation', async t => {
  const f = await fixture(t);
  await f.write(next, [event('task_started',{turn_id:'parent'},-3000),call('shell','parent',-2600),
    record('inherited',-2400),event('turn_started',{turn_id:'b'},-900),
    event('token_count', { info:{ last_token_usage:usage } }, -700),
    call('exec_command','own',-600),row('compacted',{},-500),event('turn_aborted',{turn_id:'b'},-450)
  ],false,{forked_from_id:id});
  const item = (await f.read()).threads[next];
  assert.equal(item.context,null);
  assert.deepEqual([item.turns,item.tools,item.lastTool,item.calls,item.startedAt], [1,1,'exec_command',0,0]);
});

test('Only recent, active, directly linked subagents from the current parent turn are counted', async t => {
  const f = await fixture(t);
  const parent = parent_thread_id => ({source:{subagent:{thread_spawn:{parent_thread_id}}}});
  const key = i => id.slice(0,-1) + i;
  const start = delta => event('task_started', {turn_id:'demo'}, delta);
  await f.write(id, [start(-600000)]);
  await f.write(next, [start(-300000), call('functions.exec_command','c',-1050)], false, parent(id));
  await f.write(key(3), [start(-1400)], false, parent(next));  // grandchild
  await f.write(key(4), [start(-301000)], false, parent(id)); // stale
  await f.write(key(5), [start(-900), event('task_complete', { turn_id:'demo' },-100)], false, parent(id));
  await f.write(key(6), [start(-1000)], true, parent(id));
  await f.write(key(7), [start(-700000), call('shell','a',-10)], false, parent(id)); // previous turn
  await f.write(key(8), [start(-1000)], false, {parent_thread_id:id}); // ambiguous
  await f.write(key(9), [start(-1000), event('turn_aborted',{},-500)], false, parent(id));
  const report = await f.read();
  assert.equal(report.threads[id].subs,1);
  assert.equal(report.threads[next].subs,1);
  assert.equal(report.threads[next].lastTool,'exec_command');
  const expired = await f.read(new Date(+now+180000));
  assert.equal(expired.threads[id].subs,0);
  assert.equal(expired.threads[next].subs,0);
  await f.write(id,[start(-600000),event('task_complete',{turn_id:'demo'},-10)]);
  assert.equal((await f.read()).threads[id].subs,0);
});

test('An interrupted turn or compaction invalidates the context until the next snapshot', async t => {
  const f = await fixture(t);
  const snapshot = event('token_count', {info:{last_token_usage:usage,model_context_window:400}}, -150);
  await f.write(id,[event('task_started',{turn_id:'a'},-300),snapshot,event('turn_aborted',{turn_id:'a'},-10)]);
  await f.write(next,[snapshot,event('context_compacted',{},-10)]);
  const report = await f.read();
  assert.equal(report.threads[id].context,null);
  assert.equal(report.threads[next].context,null);
  await f.write(next,[snapshot,event('context_compacted',{},-10),event('token_count',{info:{last_token_usage:{total_tokens:2}}})]);
  assert.deepEqual((await f.read()).threads[next].context,{ used:2, window:null, at:+now });
});

test('Serialized quota reader requires both active identities and one coherent Codex sample', t => {
  const at = +now - 1000, resetsAt = +now / 1000 + 1;
  const five = { used_percent:0, limit_window_seconds:18000, reset_at:resetsAt };
  const week = { used_percent:47, window_minutes:10080, resets_at:resetsAt + 500 };
  const queries = [
    { queryKey:['vscode','account-info'], state:{ status:'success',data:{accountId:'acct',userId:'user'} } },
    { queryKey:['rate-limit-status','user','acct'], state:{ status:'success',dataUpdatedAt:at,
      data:{rate_limit:{primary_window:week,secondary_window:five}} } }
  ];
  const client = {getQueryCache:() => ({getAll:() => queries})};
  const saved = globalThis.document;
  globalThis.document = { getElementById:() => ({__reactFiber$test:{memoizedProps:{client}}}) };
  t.after(() => { if (saved === undefined) delete globalThis.document; else globalThis.document = saved; });
  const factory = new Function('return (' + installLiveQuota.toString() + ')')();
  const live = factory(true);
  const match = { at, five:{used:0,minutes:300,resetsAt},week:{used:47,minutes:10080,resetsAt:resetsAt+500} };
  assert.deepEqual(live.currentWindows(+now),match);
  const stale = structuredClone(queries[1]);
  stale.state.dataUpdatedAt = at + 100;
  stale.state.data.account_id = 'other';
  queries.push(stale);
  assert.deepEqual(live.currentWindows(+now),match);
  assert.deepEqual(live.currentWindows(+now + 1000),{...match,five:null});
  assert.equal(live.currentWindows(+now + 600000),null);
  queries[0].state.data.userId = 'new';
  assert.equal(live.currentWindows(+now),null);
  queries[0].state.data.userId = 'user';
  queries[1].state.data.rate_limit.limit_id = 'code_review';
  assert.equal(live.currentWindows(+now),null);
  assert.equal(factory(false).currentWindows(+now),null);
  live.dispose();
  assert.equal(live.currentWindows(+now),null);
});
