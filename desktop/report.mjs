import { basename } from 'node:path';
import { localDay, scan, uuid } from './history.mjs';
import { activityReport, dailyActivity } from './periods.mjs';

const modelLabel = model => typeof model === 'string' && /^[\w.-]{1,100}$/.test(model) ? model : '未知模型';

// Do not attach titles, paths, response IDs or native query objects here.
// Input counts already include cached tokens. Legacy deltas lack call identities.
function studioMetrics(now) {
  const threads = new Map();
  const activityByDay = new Map();
  function summarize(days, length, subagents) {
    // Local calendar boundaries match dailyActivity even across DST changes.
    const start = length ? +new Date(now.getFullYear(), now.getMonth(), now.getDate() - length + 1) : -Infinity;
    const sessions = new Set(), hours = Array(24).fill(0), models = new Map();
    for (const day of days) {
      if (day.start < start) continue;
      const local = activityByDay.get(day.start);
      for (const id of local.sessions) if (!subagents.has(id)) sessions.add(id);
      for (let h = 0; h < 24; h++) hours[h] += local.hours[h];
      for (const [name, stats] of day.modelStats) {
        if (modelLabel(name) === '未知模型' || uuid.test(name)) continue;
        if (!models.has(name)) models.set(name, { name, tokens:0, calls:0 });
        const model = models.get(name);
        model.tokens += stats.tokens;
        model.calls += stats.responses;
      }
    }
    const peak = Math.max(...hours);
    const favorite = [...models.values()].sort((a,b) =>
      b.tokens - a.tokens || b.calls - a.calls || a.name.localeCompare(b.name))[0];
    return { sessions:sessions.size, peakHour:peak ? hours.indexOf(peak) : null, model:favorite?.name ?? null };
  }
  function thread(id) {
    if (!threads.has(id)) threads.set(id, { total:0, input:0, cached:0, output:0, calls:0, history:[] });
    return threads.get(id);
  }
  return {
    add({ time, u, model, legacy }, id) {
      const stamp = new Date(time), hour = stamp.getHours();
      const day = stamp.setHours(0,0,0,0);
      if (!activityByDay.has(day)) activityByDay.set(day, { sessions:new Set(), hours:Array(24).fill(0) });
      const local = activityByDay.get(day);
      local.sessions.add(id);
      if (!legacy) local.hours[hour]++;
      const item = thread(id);
      item.total += u.total_tokens;
      item.input += u.input_tokens;
      item.cached += u.cached_input_tokens;
      item.output += u.output_tokens;
      if (legacy) return;
      item.calls++;
      const history = item.history;
      if (history.length >= 12 && time < history[11].at) return;
      let pos = 0;
      while (pos < history.length && history[pos].at > time) pos++;
      history.splice(pos, 0, { at:time, total:u.total_tokens, input:u.input_tokens,
        cached:u.cached_input_tokens, output:u.output_tokens, model:modelLabel(model) });
      if (history.length > 12) history.pop();
    },
    serialize(sessions, days) {
      const subagents = new Set();
      for (const { id, studio, archive, parentThreadId } of sessions) {
        if (parentThreadId) subagents.add(id);
        const item = thread(id);
        Object.assign(item, studio, { model:modelLabel(studio.model || item.history[0]?.model), subs:0 });
        if (archive) item.startedAt = item.turnTools = 0;
      }
      // A missing completion event alone is not proof of a running agent.
      // Only an explicit direct child active during this turn can contribute.
      for (const { id, parentThreadId } of sessions) {
        const parent = threads.get(parentThreadId);
        if (!parent?.startedAt) continue;
        const child = threads.get(id);
        if (child.startedAt >= parent.startedAt && child.at >= child.startedAt &&
            child.at <= +now && +now - child.at <= 180_000) parent.subs++;
      }
      return {
        threads:Object.fromEntries(threads),
        ranges:Object.fromEntries([0,7,30].map(length => [length, summarize(days, length, subagents)])),
        days:days.map(({start, totals, modelStats}) => {
          const models = new Map();
          for (const [name, value] of modelStats) {
            const model = modelLabel(name);
            models.set(model, (models.get(model) ?? 0) + value.tokens);
          }
          return { date:localDay(new Date(start)), sessions:activityByDay.get(start).sessions.size,
            calls:totals.responses, total:totals.tokens, models:Object.fromEntries(models) };
        }).sort((a,b) => a.date.localeCompare(b.date))
      };
    }
  };
}

export async function buildReport({ home, homes, now = new Date(), cache } = {}) {
  const usage = [];
  const daily = dailyActivity();
  const studio = studioMetrics(now);
  const pathsSeen = new Set();
  const requests = [];
  const activityEvents = [];
  const threads = new Map();
  const limits = new Map();
  const recent = new Date(now);
  recent.setHours(0, 0, 0, 0);
  recent.setDate(recent.getDate() - 30);
  const result = await scan({
    home, homes, now, cache,
    onUsage(record, session) {
      if (record.time > +now) return;
      studio.add(record, session.id);
      daily.addRecord(record, session.project);
      activityEvents.push([record.time, record.u.total_tokens]);
      if (session.project) pathsSeen.add(session.project);
      if (record.time < +recent) return;
      usage.push([record, session.project]);
      if (record.legacy) return;
      threads.set(session.id, { id: session.id, title: session.title, project: basename(session.project) });
      const { time, responseId, model, u } = record;
      requests.push({ time, id: responseId, thread: session.id, model: model || '未知模型',
        input: u.input_tokens, cached: u.cached_input_tokens, output: u.output_tokens, total: u.total_tokens });
    },
    onQuota(sample) {
      const key = sample.limitId || 'codex';
      if (!limits.has(key) || Date.parse(sample.at) > Date.parse(limits.get(key).at)) limits.set(key, sample);
    }
  });
  const quota = limits.get('codex') || result.quota;
  const weekly = [quota?.primary, quota?.secondary].find(w => w?.minutes === 10080);
  const activity = activityReport(now, weekly?.resetsAt * 1000);
  for (const [record,project] of usage) activity.addRecord(record, project);
  requests.sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
  // Compare consecutive samples from the same chat and model, using cache-inclusive Codex input.
  const previous = new Map();
  for (const row of requests) {
    const key = JSON.stringify([row.thread, row.model]);
    const last = previous.get(key);
    if (last && row.time - last.time <= 180000 && row.input >= Math.max(4000, last.input * 0.6)
      && last.cached >= 4000 && last.cached / last.input >= 0.5 && row.cached / row.input < 0.2
      && last.cached / last.input - row.cached / row.input >= 0.4 && row.cached < last.cached / 2) {
      row.cacheDrop = true;
    }
    if (row.input >= 2000) previous.set(key, row);
  }
  const periods = activity.serialize();
  const paths = [...pathsSeen];
  const names = new Map(paths.map(path => {
    const parts = path.split(/[\\/]/).filter(Boolean);
    let label = parts.pop() || path;
    while (parts.length && paths.some(other => other !== path && (other === label || other.endsWith('/'+label) || other.endsWith('\\'+label)))) label = parts.pop() + '/' + label;
    return [path,label];
  }));
  const days = daily.serialize();
  for (const range of [...Object.values(periods), ...days]) {
    range.projects = range.projects.map(([path,stats]) => [names.get(path) || '未知项目',stats]);
  }
  return { quota, studio: studio.serialize(result.sessions, days),
    limits: [...limits.values()].sort((a,b) => Date.parse(b.at) - Date.parse(a.at)),
    generatedAt: result.generatedAt, periods, days, activityEvents:activityEvents.sort((a,b) => a[0] - b[0]), requests: requests.reverse(),
    threads: Object.fromEntries(threads), partial: Object.values(result.issues).some(Boolean) };
}
