import test from 'node:test';
import assert from 'node:assert/strict';
import { installI18n, MESSAGES } from '../desktop/i18n.mjs';
import { installLiveQuota } from '../desktop/live-quota.mjs';
import { installQuotaRing } from '../desktop/quota-ring.mjs';

function element(attrs = {}) {
  return {
    attrs,
    setAttribute(key, value) { attrs[key] = value; },
    getAttribute(key) { return attrs[key] ?? null; },
    removeAttribute(key) { delete attrs[key]; }
  };
}

function fixture(locale = 'zh-CN', getAll) {
  const arcs = [element(), element()];
  const center = element();
  const svg = { parentElement: center, querySelectorAll: () => arcs };
  const button = element({
    'aria-description': '5-hour usage: 95% left. Weekly usage: 80% left',
    'aria-describedby': 'tip', 'aria-controls': 'menu'
  });
  button.querySelector = () => ({ ownerSVGElement: svg });
  const tip = ['95% remaining', '80% remaining'].map(textContent => ({ ...element(), textContent }));
  const menu = ['95% left', '80% left', '0 credits'].map(textContent => ({ ...element(), textContent }));
  const client = { getQueryCache: () => ({ getAll }) };
  const root = getAll ? { __reactFiber$test: { memoizedProps: { client } } } : null;
  const doc = {
    createElement: () => ({ remove() {} }), head: { append() {} },
    querySelector: () => button,
    getElementById: id => id === 'root' ? root : id && ({ querySelectorAll: () => id === 'tip' ? tip : menu })
  };
  const live = new Function('document', 'return (' + installLiveQuota.toString() + ')')(doc)(true);
  const install = new Function('document', 'return (' + installQuotaRing.toString() + ')')(doc);
  const ring = install(installI18n(MESSAGES, locale), live);
  return { ring, button, tip, menu, center, arcs };
}

const quota = {
  primary: { minutes: 10080, used: 20, resetsAt: 288000 },
  secondary: { minutes: 300, used: 5, resetsAt: 5520 }
};

test('both popups mirror the active native hover text verbatim, even without quota samples', () => {
  const { ring, button, menu, tip } = fixture();
  const rows = [
    { value: { text: '剩余 95%' }, hover: { text: '1小时 16分后重置' } },
    { value: { text: '剩余 80%' }, hover: { text: '1天 19小时后重置' } }
  ];
  const root = { stateNode: { current: {} } };
  button.__reactFiber$test = { return: {
    memoizedProps: { menu: { rows: [] } },
    alternate: { memoizedProps: { menu: { rows } } },
    return: root
  } };
  ring.sync(null, 0);
  for (const list of [tip, menu]) {
    rows.forEach((row, i) => assert.equal(list[i].attrs['data-pt-reset'], row.hover.text));
  }
  button.removeAttribute('aria-controls');
  rows[0].hover.text = '1小时 15分后重置';
  rows[1].value.text = '剩余 79%';
  ring.sync(quota, 0);
  assert.equal(tip[0].attrs['data-pt-reset'], rows[0].hover.text);
  assert.equal(tip[1].attrs['data-pt-reset'], '3天8小时后重置');
  ring.dispose();
});

test('native quota preserves decimal values, follows bilingual labels and rejects ambiguous descriptions', () => {
  const { ring, button, center, arcs } = fixture();
  for (const desc of [
    '5h 68.5% weekly 42.7%',
    '周剩余42.7%，5小时剩余68.5%',
    'Weekly usage: 42.7% left. 5-hour usage: 68.5% left',
    '42,7％ remaining (week), 68,5％ remaining (5 hours)',
    '５小時剩餘６８.５％，每週剩餘４２.７％'
  ]) {
    button.attrs['aria-description'] = desc;
    ring.sync(null);
    const { five, week } = ring.currentWindows();
    assert.equal(100 - five.used, 68.5, desc);
    assert.equal(100 - week.used, 42.7, desc);
    assert.equal(center.attrs['data-pt-meter'], '42.7', desc);
  }
  for (const desc of ['68% 42%', '5h 68.5%', '5h 12% 5h 34%', 'Weekly 2% 5h 101%',
    '5h -0.3% weekly 52%', '5h 44% used weekly 81% used', 'weekly 5h 68% 42%']) {
    button.attrs['aria-description'] = desc;
    ring.sync(null);
    assert.equal(ring.currentWindows(), null, desc);
    for (const node of [center, ...arcs]) assert.deepEqual(node.attrs, {}, desc);
  }
});

test('weekly-first meter binds colors and reset times in the same order as its arcs', () => {
  const { ring, button, tip, arcs } = fixture();
  button.attrs['aria-description'] = '周剩余 10.5%，5 小时剩余 95%';
  ring.sync({ ...quota, primary: { ...quota.primary, used: 89.5 } }, 0);
  assert.deepEqual(arcs.map(a => a.attrs['data-pt-level']), ['low', 'normal']);
  assert.deepEqual(tip.map(a => a.attrs['data-pt-reset']), ['3天8小时后重置', '1小时32分后重置']);
});

test('the verified account wins over stale labels and never borrows a missing window across sign-in changes', () => {
  let queries = [];
  const { ring, button, center } = fixture('en', () => queries);
  button.attrs['aria-description'] = '5h 68% weekly 42%';
  ring.sync(null);
  assert.equal(center.attrs['data-pt-meter'], '42');
  const account = { queryKey: ['vscode', 'account-info'], state: {
    status: 'success', data: { userId: 'one', accountId: 'group' } } };
  const limit = { primary_window: { used_percent: 20, window_minutes: 300, reset_at: 99 },
    secondary_window: { used_percent: 60, window_minutes: 10080, reset_at: 200 } };
  queries = [account, { queryKey: ['rate-limit-status', 'one', 'group'], state: {
    status: 'success', dataUpdatedAt: 1000, data: { rate_limit: limit } } }];
  ring.sync(null, 1000);
  assert.deepEqual(center.attrs, {});
  assert.deepEqual(ring.currentWindows(1000), { at: 1000, five: { used: 20, minutes: 300, resetsAt: 99 },
    week: { used: 60, minutes: 10080, resetsAt: 200 } });
  assert.equal(ring.currentWindows(99000).five, null);
  assert.equal(ring.currentWindows(99000).week.used, 60);
  assert.equal(ring.currentWindows(200000), null);
  delete limit.secondary_window;
  assert.equal(ring.currentWindows(1000).week, null);
  assert.equal(ring.currentWindows(1000).five.used, 20);
  account.state.data.userId = 'two';
  assert.equal(ring.currentWindows(1000), null);
  queries = [];
  assert.equal(ring.currentWindows(1000), null);
});

test('missing durations require an unambiguous percentage match with this account', () => {
  const limit = { primary_window: { used_percent: 57.3 }, secondary_window: { used_percent: 31.5 } };
  const { ring, button } = fixture('en', () => [
    { queryKey: ['vscode', 'account-info'], state: { status: 'success', data: { userId: 'one', accountId: 'group' } } },
    { queryKey: ['rate-limit-status', 'one', 'group'], state: {
      status: 'success', dataUpdatedAt: 1000, data: { rate_limit: limit } } }
  ]);
  button.attrs['aria-description'] = '5h 68.5% weekly 42.7%';
  assert.equal(ring.currentWindows().week.used, 57.3);
  assert.equal(ring.currentWindows().five.used, 31.5);
  button.attrs['aria-description'] = '5h 68.5% weekly 68.5%';
  assert.equal(ring.currentWindows(), null);
  button.attrs['aria-description'] = '5h 68% weekly 42%';
  assert.equal(ring.currentWindows(), null);
});

test('only English fallback countdowns use spaces between time components', () => {
  for (const [locale, short, long] of [
    ['zh-CN', '1小时16分后重置', '1天19小时后重置'],
    ['en', 'Resets in 1h 16m', 'Resets in 1d 19h']
  ]) {
    const { ring, menu, tip } = fixture(locale);
    ring.sync({
      primary: { ...quota.primary, resetsAt: 43 * 3600 },
      secondary: { ...quota.secondary, resetsAt: 76 * 60 }
    }, 0);
    for (const rows of [tip, menu]) {
      assert.equal(rows[0].attrs['data-pt-reset'], short);
      assert.equal(rows[1].attrs['data-pt-reset'], long);
    }
    ring.dispose();
  }
});

test('whole days and hours keep the smaller unit, sub-hour times show minutes only', () => {
  const { ring, menu } = fixture();
  for (const [minutes, expected] of [[1440, '1天0小时后重置'], [60, '1小时0分后重置'], [16, '16分后重置']]) {
    ring.sync({ ...quota, primary: { ...quota.primary, resetsAt: minutes * 60 } }, 0);
    assert.equal(menu[1].attrs['data-pt-reset'], expected);
  }
  ring.dispose();
});

test('native ring shows the lower remaining percentage and colors each arc independently', () => {
  const { ring, button, center, arcs } = fixture();
  ring.sync(quota, 0);
  assert.equal(center.attrs['data-pt-meter'], '80');
  assert.deepEqual(arcs.map(a => a.attrs['data-pt-level']), ['normal', 'normal']);
  button.attrs['aria-description'] = '5 小时剩余 0%。每周剩余 20%';
  ring.sync(null, 0);
  assert.equal(center.attrs['data-pt-meter'], '0');
  assert.deepEqual(arcs.map(a => a.attrs['data-pt-level']), ['critical', 'low']);
  button.attrs['aria-description'] = '5-hour usage: 100% left. Weekly usage: 100% left';
  ring.sync(null, 0);
  assert.equal(center.attrs['data-pt-meter'], '100');
  ring.dispose();
  for (const node of [center, ...arcs]) assert.deepEqual(node.attrs, {});
});

test('both native popups get countdowns in native order without modifying credits or stale rows', () => {
  const { ring, button, menu, tip } = fixture();
  ring.sync(quota, 0);
  for (const list of [tip, menu]) {
    assert.equal(list[0].attrs['data-pt-reset'], '1小时32分后重置');
    assert.equal(list[1].attrs['data-pt-reset'], '3天8小时后重置');
  }
  assert.deepEqual(menu[2].attrs, {});
  button.removeAttribute('aria-describedby');
  ring.sync(quota, 5520000);
  assert.deepEqual(tip[0].attrs, {});
  assert.equal(menu[0].attrs['data-pt-reset'], '待刷新');
  ring.sync({ ...quota, limitId: 'code_review' }, 0);
  assert.equal(menu[1].attrs['data-pt-reset'], '重置时间未知');
  button.removeAttribute('aria-description');
  ring.sync(null);
  assert.deepEqual(menu[1].attrs, {});
});
