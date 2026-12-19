// Runs inside the Codex Electron renderer. Keep self-contained (no module-scope references).
export function installLiveQuota(enabled = true) {
  function windowInfo(w) {
    if (!w || typeof w !== 'object' || !Number.isFinite(w.used_percent)) return null;
    const minutes = Number.isFinite(w.window_minutes)
      ? w.window_minutes
      : Number.isFinite(w.limit_window_seconds)
        ? Math.round(w.limit_window_seconds / 60)
        : null;
    const resetsAt = Number.isFinite(w.reset_at)
      ? w.reset_at
      : Number.isFinite(w.resets_at)
        ? w.resets_at
        : null;
    return { used: w.used_percent, minutes, resetsAt };
  }

  function toSample(block, at, fallbackId) {
    if (!block || typeof block !== 'object') return null;
    const rl = block.rate_limit && typeof block.rate_limit === 'object' ? block.rate_limit : block;
    const primary = windowInfo(rl.primary_window ?? rl.primary);
    const secondary = windowInfo(rl.secondary_window ?? rl.secondary);
    if (!primary && !secondary) return null;
    const limitId = block.metered_feature || block.limit_id || block.limit_name || rl.limit_id || fallbackId || null;
    return { at, limitId, primary, secondary, live: true };
  }

  function activeAccount(queries) {
    let account = null;
    for (const q of queries) {
      const key = q?.queryKey;
      if (!Array.isArray(key) || key[0] !== 'vscode' || key[1] !== 'account-info') continue;
      const data = q.state?.data;
      if (q.state?.status !== 'success' || !data?.accountId || !data.userId ||
          (account && (data.accountId !== account.accountId || data.userId !== account.userId))) return null;
      account = data;
    }
    return account;
  }

  function matchesAccount(key, data, account) {
    // Explicit identities take precedence over any stale IDs in the query key.
    return (data.account_id != null ? data.account_id === account.accountId : key.includes(account.accountId))
      && (data.user_id != null ? data.user_id === account.userId : key.includes(account.userId));
  }

  function extractFromQueries(queries) {
    if (!Array.isArray(queries) || !queries.length) return [];
    const account = activeAccount(queries);
    if (!account) return [];
    let best = null;
    for (const q of queries) {
      const key = q?.queryKey;
      if (!Array.isArray(key) || key[0] !== 'rate-limit-status' || key[1] === 'image-generation') continue;
      if (q.state?.status !== 'success') continue;
      const data = q.state?.data;
      if (!data || typeof data !== 'object' || !matchesAccount(key, data, account)) continue;
      const updatedMs = q.state?.dataUpdatedAt;
      if (!Number.isFinite(updatedMs) || updatedMs <= 0) continue;

      const at = new Date(updatedMs).toISOString();
      const byId = new Map();
      const addSample = sample => {
        if (!sample) return;
        const id = sample.limitId || 'codex';
        if (!byId.has(id)) byId.set(id, sample);
      };
      addSample(toSample(data.rate_limit, at, 'codex'));
      addSample(toSample(data.code_review_rate_limit, at, 'code_review'));
      if (Array.isArray(data.additional_rate_limits)) {
        for (const item of data.additional_rate_limits) {
          const extra = toSample(item, at, null);
          if (extra?.limitId) addSample(extra);
        }
      }
      if (byId.size && (!best || updatedMs > best.updatedMs)) {
        best = { updatedMs, samples: [...byId.values()] };
      }
    }
    return best ? best.samples : [];
  }

  function merge(baseQuota, baseLimits, liveSamples) {
    const map = new Map();
    const ingest = (sample, preferOnTie) => {
      if (!sample || typeof sample !== 'object') return;
      const key = sample.limitId || 'codex';
      const existing = map.get(key);
      const nextTime = Date.parse(sample.at);
      const prevTime = existing ? Date.parse(existing.at) : Number.NEGATIVE_INFINITY;
      if (!existing || (Number.isFinite(nextTime) && (preferOnTie ? nextTime >= prevTime : nextTime > prevTime))) {
        map.set(key, sample);
      }
    };
    if (Array.isArray(baseLimits)) for (const sample of baseLimits) ingest(sample, false);
    if (baseQuota) ingest(baseQuota, false);
    if (Array.isArray(liveSamples)) for (const sample of liveSamples) ingest(sample, true);
    const limits = [...map.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const quota = map.get('codex') || limits[0] || baseQuota || null;
    return { quota, limits };
  }

  function findQueryClient() {
    if (typeof document === 'undefined') return null;
    const roots = new Set();
    const byId = document.getElementById?.('root');
    if (byId) roots.add(byId);
    if (document.body?.firstElementChild) roots.add(document.body.firstElementChild);
    if (document.body?.children) {
      for (const child of document.body.children) roots.add(child);
    }
    const queue = [];
    for (const el of roots) {
      let keys;
      try { keys = Object.keys(el); } catch { continue; }
      for (const k of keys) {
        if (k.startsWith('__reactContainer') || k.startsWith('__reactFiber')) {
          const node = el[k];
          if (node) queue.push(node);
        }
      }
    }
    const seen = new Set();
    let head = 0;
    while (head < queue.length && seen.size < 2000) {
      const fiber = queue[head++];
      if (!fiber || seen.has(fiber)) continue;
      seen.add(fiber);
      const props = fiber.memoizedProps;
      if (props && typeof props === 'object') {
        if (props.client && typeof props.client.getQueryCache === 'function') return props.client;
        if (props.value && typeof props.value.getQueryCache === 'function') return props.value;
      }
      if (fiber.stateNode?.current && !seen.has(fiber.stateNode.current)) queue.push(fiber.stateNode.current);
      if (fiber.child && !seen.has(fiber.child)) queue.push(fiber.child);
      if (fiber.sibling && !seen.has(fiber.sibling)) queue.push(fiber.sibling);
    }
    return null;
  }

  let client = null;
  let unsubscribe = null;
  let samples = [];
  let signature = '';
  // Once the client identifies an account or limit, an unscoped sidebar may
  // belong to the previous login. Never restore that fallback after sign-out.
  let nativeOnly = true;
  const listeners = new Set();

  function readQueries() {
    if (!client) return [];
    try {
      const queries = client.getQueryCache()?.getAll();
      if (Array.isArray(queries)) {
        if (nativeOnly && queries.some(isRelevantQuery)) nativeOnly = false;
        return queries;
      }
    } catch {}
    nativeOnly = false;
    return [];
  }

  function readFromClient() {
    if (!client) return false;
    let next = [];
    try {
      next = extractFromQueries(readQueries());
    } catch {
      // A disappearing cache can indicate a sign-out. Invalidate the old sample.
      next = [];
    }
    const nextSig = JSON.stringify([nativeOnly, next]);
    if (nextSig === signature) return false;
    signature = nextSig;
    samples = next;
    for (const fn of listeners) {
      try { fn(samples); } catch {}
    }
    return true;
  }

  function isRelevantQuery(query) {
    const key = query?.queryKey;
    if (!Array.isArray(key)) return false;
    return (key[0] === 'rate-limit-status' && key[1] !== 'image-generation')
      || (key[0] === 'vscode' && key[1] === 'account-info');
  }

  function sync(forceRead = false) {
    if (!enabled) return false;
    let newlyAttached = false;
    if (!client) {
      try { client = findQueryClient(); } catch { client = null; }
      if (!client) return false;
      newlyAttached = true;
      try {
        const cache = client.getQueryCache?.();
        if (typeof cache?.subscribe === 'function') {
          unsubscribe = cache.subscribe(event => {
            if (!event?.query || isRelevantQuery(event.query)) readFromClient();
          });
        }
      } catch {}
    }
    return (newlyAttached || forceRead) ? readFromClient() : false;
  }

  sync(true);

  return {
    // A shared renderer can still hold the last account's query after switching.
    // Require both identities and never fill missing windows from another sample.
    currentWindows(now = Date.now(), readNative) {
      const queries = readQueries();
      if (nativeOnly) return readNative?.() ?? null;
      const info = activeAccount(queries);
      if (!info) return null;
      let latest = null;
      for (const q of queries) {
        const key = q?.queryKey, data = q?.state?.data, at = q?.state?.dataUpdatedAt;
        if (!Array.isArray(key) || key[0] !== 'rate-limit-status' || key[1] === 'image-generation' ||
            q.state?.status !== 'success' || !data?.rate_limit || !Number.isFinite(at) || at <= 0 ||
            at <= (latest?.at ?? 0)) continue;
        if (!matchesAccount(key, data, info)) continue;
        if ((data.limit_id && data.limit_id !== 'codex') ||
            (data.metered_feature && data.metered_feature !== 'codex')) continue;
        const sample = toSample(data.rate_limit, '', 'codex');
        if (sample?.limitId === 'codex') latest = { sample, at };
      }
      if (!latest) return null;
      const { sample, at } = latest;
      const valid = [sample.primary, sample.secondary].filter(w =>
        w && w.used >= 0 && w.used <= 100 && (w.resetsAt == null || w.resetsAt * 1000 > now));
      let five = valid.find(w => w.minutes === 300) ?? null;
      let week = valid.find(w => w.minutes === 10080) ?? null;
      // Some clients omit durations. A label can identify a verified sample
      // only when its percentage is an exact, unambiguous match in both directions.
      if (valid.some(w => w.minutes == null)) {
        const labels = readNative?.();
        const bind = (label, other) => {
          if (!label || label.used === other?.used) return null;
          const matches = valid.filter(w => w.minutes == null && Math.abs(w.used - label.used) < 1e-8);
          return matches.length === 1 ? { ...matches[0], minutes: label.minutes } : null;
        };
        five ??= bind(labels?.five, labels?.week);
        week ??= bind(labels?.week, labels?.five);
      }
      return five || week ? { five, week, at } : null;
    },
    get samples() { return samples; },
    merge,
    extractFromQueries,
    sync,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose() {
      try { unsubscribe?.(); } catch {}
      unsubscribe = null;
      client = null;
      listeners.clear();
    }
  };
}
