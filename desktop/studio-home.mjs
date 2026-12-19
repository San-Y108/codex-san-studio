// Stand-alone renderer helper. Only aggregate daily usage is needed by this view.
export function mountStudioHome(host) {
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function icon(d) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
    return svg;
  }
  const style = el('style', '', `
    .home {container:studio-home/inline-size}
    .home .greeting {max-width:100%;line-height:1.24}
    .home .greeting svg:first-child {transition:transform .35s ease}
    .home .greeting:hover svg:first-child {transform:rotate(30deg)}
    .home .home-panel {padding:9px 12px 10px}
    .home .toolbar {margin-bottom:7px}
    .home .tabs button {padding:3px 7px}
    .home .cell {padding:5px 9px;gap:1px}
    .home .cell small {font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .home .cell b {line-height:1.3;letter-spacing:-.2px}
    .home .heat {gap:2.5px;margin-top:9px}
    .home .heat i {height:clamp(6px,.9vh,7px);border-radius:2px}
    .home .heat i:not([data-v]) {background:color-mix(in srgb,var(--blue) 8%,var(--tile))}
    .home .heat i:hover {outline:1.5px solid var(--blue);outline-offset:0}
    .home .heat[data-daily] {height:63px;align-items:end;grid-template-rows:1fr;gap:4px}
    .home .heat[data-daily] i {height:var(--bar-height);min-height:3px;border-radius:3px 3px 1px 1px}
    .home .heat-labels {display:flex;align-items:center;justify-content:space-between;gap:4px;
      margin:4px 0 0;line-height:14px;font-size:10px;color:var(--muted);white-space:nowrap}
    .home .heat-labels output {overflow:hidden;text-overflow:ellipsis;min-width:0}
    .home .home-models {max-height:135px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
    .home .home-model {display:grid;grid-template-columns:minmax(72px,1.2fr) minmax(36px,1fr) 64px 44px;
      gap:10px;align-items:center;height:27px;font-size:11.5px;color:var(--muted);text-align:right}
    .home .home-model b {white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:530;text-align:left}
    .home .home-track {height:6px;background:var(--tile);border-radius:10px;overflow:hidden}
    .home .home-track i {height:100%;display:block;background:var(--blue);border-radius:inherit}
    .home .home-empty {text-align:center;color:var(--muted);font-size:12px;padding:20px 0}
    @container studio-home (max-width:370px) {
      .home .greeting {font-size:16px;gap:6px}
      .home .tabs {gap:1px}
      .home .tabs button {padding-inline:4px}
      .home .cell {padding-inline:6px}
      .home .cell b {font-size:13px}
      .home .home-model {gap:5px;grid-template-columns:minmax(50px,1fr) 25% 50px 36px}
      .home .heat {gap:2px}
    }
    @container studio-home (max-width:255px) {
      .home .toolbar {flex-wrap:wrap}
      .home .home-model {grid-template-columns:minmax(44px,1fr) 44px 34px}
      .home .home-track {display:none}
    }
    @media(max-height:690px) {
      .home .heat-labels {display:none}
      .home .home-models {max-height:81px}
    }`);
  const heading = el('button', 'greeting');
  heading.type = 'button';
  heading.setAttribute('aria-controls', 'studio-home-panel');
  const star = 'M12 1.5v21M1.5 12h21M6.75 2.91l10.5 18.18M2.91 6.75l18.18 10.5M17.25 2.91 6.75 21.09M21.09 6.75 2.91 17.25';
  heading.append(icon(star), el('span', '', 'What’s up next?'), icon('m6 9 6 6 6-6'));
  const panel = el('section', 'home-panel');
  panel.id = 'studio-home-panel';
  panel.setAttribute('aria-label', '本地用量统计');
  panel.hidden = true;
  const controls = el('div', 'toolbar'), content = el('div', 'home-content');
  const buttons = [];
  let pending=false;
  let mode = 'overview', range = 0, small = false, calendar, days, cacheKey, disposed = false;
  const preferences = new Map();
  function group(label, options, selected, select) {
    const wrap = el('div', 'tabs');
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', label);
    for (const [value, name] of options) {
      const button = el('button', '', name);
      button.type = 'button';
      button.onclick = () => { if (selected() !== value) { select(value); paint(); } };
      buttons.push(() => button.setAttribute('aria-pressed', String(selected() === value)));
      wrap.append(button);
    }
    return wrap;
  }
  controls.append(
    group('视图', [['overview','概览'], ['models','模型']], () => mode, v => { mode = v; }),
    group('统计周期', [[0,'全部'], [30,'30 天'], [7,'7 天']], () => range, v => { range = v; })
  );
  panel.append(controls, content);
  host.append(style, heading, panel);
  const chars = '···+ .∙ ·· : ··  /  ··∙-·  · ·  ';
  host.dataset.dots = Array.from({length:2200}, (_,i) => chars[(i * 43 + (i * i >>> 4)) % chars.length]).join('');

  const full = new Intl.NumberFormat('en-US');
  const short = new Intl.NumberFormat('en-US', { notation:'compact', maximumFractionDigits:1 });
  const format = n => (n >= 10000 ? short : full).format(n);
  const number = n => Number.isFinite(n) && n >= 0 ? n : 0;
  // Encode local calendar dates on a UTC day axis to avoid skipping a day at DST transitions.
  const iso = n => new Date(n * 86400000).toISOString().slice(0, 10);
  const shortDate = d => d.slice(5).replace('-', '/');
  function overview(rows) {
    const sum = name => rows.reduce((n, row) => n + number(row[name]), 0);
    const grid = el('div', 'grid');
    // Sessions are unique per date only. Adding them would overcount multi-day threads.
    for (const [name, count] of [['活跃天数', rows.length], ['请求次数', sum('calls')], ['总 Tokens', sum('total')]]) {
      const cell = el('div', 'cell');
      cell.append(el('small', '', name), el('b', '', format(count)));
      cell.title = name + ' · ' + full.format(count);
      grid.append(cell);
    }
    const heat = el('div', 'heat');
    const length = range || 26 * 7;
    const first = calendar - length + 1;
    const amount = new Map(rows.map(row => [row.date, number(row.total)]));
    const ticks = Array.from({length}, (_,i) => iso(first + i));
    const max = Math.max(1, ...ticks.map(d => amount.get(d) || 0));
    const caption = range ? '每日 Tokens' : '近 26 周 · 每日 Tokens';
    const labels = el('div', 'heat-labels');
    const hint = el('output', '', caption);
    labels.append(el('span', '', shortDate(ticks[0])), hint, el('span', '', shortDate(ticks.at(-1))));
    heat.setAttribute('role', 'img');
    heat.setAttribute('aria-label', caption + '，' + ticks[0] + ' 至 ' + ticks.at(-1));
    heat.toggleAttribute('data-daily', Boolean(range));
    for (const date of ticks) {
      const cell = el('i');
      const n = amount.get(date);
      cell.dataset.tip = date + ' · ' + (n == null ? '无记录' : full.format(n) + ' tokens');
      if (n > 0) {
        cell.setAttribute('data-v', '');
        cell.style.setProperty('--v', (25 + Math.round(75 * Math.sqrt(n / max))) + '%');
        if (range) cell.style.setProperty('--bar-height', (n / max * 100) + '%');
      } else if (range) cell.style.setProperty('--bar-height', '3px');
      heat.append(cell);
    }
    heat.onpointerover = event => { hint.textContent = event.target.dataset.tip || caption; };
    heat.onpointerleave = () => { hint.textContent = caption; };
    content.replaceChildren(grid, heat, labels);
  }
  function models(rows) {
    const totals = new Map();
    for (const row of rows) {
      for (const [model, value] of Object.entries(row.models ?? {})) {
        if (number(value)) totals.set(model, (totals.get(model) || 0) + value);
      }
    }
    const ranked = [...totals].sort((a,b) => b[1] - a[1]);
    const total = ranked.reduce((sum, row) => sum + row[1], 0);
    if (!total) return empty('暂无模型用量记录');
    const list = el('div', 'home-models');
    list.setAttribute('aria-label', '各模型 Token 用量及占比');
    list.setAttribute('role', 'list');
    for (const [name, count] of ranked) {
      const item = el('div', 'home-model');
      item.setAttribute('role', 'listitem');
      const track = el('span', 'home-track'), fill = el('i');
      const share = count / total * 100;
      fill.style.width = share + '%';
      track.append(fill);
      item.title = name + ' · ' + full.format(count) + ' tokens';
      item.append(el('b','',name), track, el('span','',format(count)), el('span','',share < .1 ? '<0.1%' : +share.toFixed(1) + '%'));
      list.append(item);
    }
    content.replaceChildren(list);
  }
  function empty(message) { content.replaceChildren(el('div', 'home-empty', message)); }
  function paint() {
    const open = preferences.get(small) ?? !small;
    if (heading.getAttribute('aria-expanded') !== String(open)) {
      heading.setAttribute('aria-expanded', String(open));
      heading.title = open ? '收起用量统计' : '展开用量统计';
      panel.hidden = !open;
    }
    if (!open) return;
    const key = [mode, range, calendar, pending, JSON.stringify(days)].join('|');
    if (key === cacheKey) return;
    cacheKey = key;
    for (const refresh of buttons) refresh();
    const first = range ? iso(calendar - range + 1) : '';
    const today = iso(calendar);
    const rows = days.filter(row => row?.date >= first && row.date <= today);
    if(pending) empty('正在汇总本地用量…');
    else if (!rows.length) empty('这段时间没有本地用量记录');
    else if (mode === 'overview') overview(rows);
    else models(rows);
  }
  heading.onclick = () => { preferences.set(small, panel.hidden); paint(); };
  function update({ studio, compact }) {
    if (disposed) return;
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
    const narrow = Boolean(compact);
    if (days === studio?.days && small === narrow && calendar === today) return;
    pending=Boolean(studio?.pending);
    days = Array.isArray(studio?.days) ? studio.days : [];
    calendar = today;
    small = narrow;
    paint();
  }
  return {
    update,
    dispose() {
      disposed = true;
      heading.onclick = null;
      style.remove();
      heading.remove();
      panel.remove();
      delete host.dataset.dots;
      days = cacheKey = null;
    }
  };
}
