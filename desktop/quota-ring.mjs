// Runs in the desktop renderer. Keep the native button, progress paths and Radix popups intact.
export function installQuotaRing(i18n, liveQuota) {
  const { t } = i18n;
  const style = document.createElement('style');
  style.textContent = `
    [data-pt-meter] {
      display:inline-flex;align-items:center;justify-content:center;direction:ltr;
      color:var(--color-text-primary,currentColor);font:700 10px/1 system-ui;
      font-variant-numeric:tabular-nums;letter-spacing:normal
    }
    /* The 30px SVG overflows its 28px host. Auto margins would put all overflow on one side. */
    [data-pt-meter] > svg {
      position:absolute;inset:50% auto auto 50%!important;margin:0!important;
      width:30px!important;height:30px!important;transform:translate(-50%,-50%)
    }
    [data-pt-meter] > svg + span {display:none!important}
    [data-pt-meter]::before {content:attr(data-pt-meter)}
    [data-pt-meter]::after {content:"%";font-size:6.5px;font-weight:600}
    [data-pt-meter="100"]::before {font-size:7.5px;letter-spacing:-.3px}
    [data-pt-meter="100"]::after {font-size:6px}
    [data-pt-meter*="."]::before {font-size:7px;letter-spacing:-.35px}
    [data-pt-meter*="."]::after {font-size:5px}
    [data-pt-level="normal"] {color:light-dark(#087e63,#52d6ab)!important}
    [data-pt-level="low"] {color:light-dark(#ad5700,#ffb657)!important}
    [data-pt-level="critical"] {color:light-dark(#c52f3e,#ff7474)!important}
    [data-pt-reset]::after {
      content:attr(data-pt-reset);display:block;font-size:11px;line-height:15px;
      font-weight:400;opacity:.78;white-space:nowrap;
      text-autospace:no-autospace;letter-spacing:normal;word-spacing:normal
    }
    [role="tooltip"] [data-pt-reset] + [data-pt-reset] {margin-top:5px}
    [role="menuitem"]:has([data-pt-reset]) {height:auto!important;padding-block:5px}
    [role="menuitem"] [data-pt-reset] {text-align:end}
  `;
  document.head.append(style);
  const marks = new Map();
  function mark(node, key, value) {
    if (node.getAttribute(key) !== value) node.setAttribute(key, value);
    marks.set(node, key);
  }
  function clear() {
    for (const [node, key] of marks) node.removeAttribute(key);
    marks.clear();
  }
  // The rail owns menu.rows even when the menu is closed. Each item passes
  // row.hover.text to the native tooltip without formatting it.
  function nativeRows(button) {
    const key = Object.keys(button).find(k => k.startsWith('__reactFiber'));
    if (!key) return;
    let owner;
    for (let fiber = button[key]; fiber; fiber = fiber.return) {
      if (!owner && Array.isArray(fiber.memoizedProps?.menu?.rows)) owner = fiber;
      if (!fiber.return && owner) {
        // A DOM node can still point to the previous React tree after a refresh.
        const current = fiber.stateNode?.current;
        const active = current && current !== fiber ? owner.alternate : owner;
        return active?.memoizedProps?.menu?.rows;
      }
    }
  }

  function countdown(w, now) {
    if (!Number.isFinite(w?.resetsAt)) return t('sidebarQuota.unknown');
    const left = Math.ceil((w.resetsAt * 1000 - now) / 60000);
    if (left <= 0) return t('sidebarQuota.pending');
    const days = Math.floor(left / 1440);
    const hours = Math.floor(left % 1440 / 60);
    const duration = days ? { days, hours } : { hours, minutes: left % 60 };
    const { locale } = i18n;
    let time;
    // Match Settings > Usage, including the trailing zero in whole days and hours.
    if (Intl.DurationFormat?.supportedLocalesOf(locale).length) {
      time = new Intl.DurationFormat(locale, {
        style: locale === 'en' ? 'narrow' : 'short',
        hoursDisplay: days ? 'always' : 'auto',
        minutesDisplay: days ? 'auto' : 'always'
      }).format(duration);
      if (locale === 'zh-CN') time = time.replace(/\s/g, '').replace('分钟', '分');
    } else {
      time = Object.entries(duration)
        .filter(([key, n]) => key !== 'hours' || days || n)
        .map(([key, n]) => t('sidebarQuota.' + key, { n }))
        .join(locale === 'en' ? ' ' : '');
    }
    return t('sidebarQuota.reset', { time });
  }

  // Keep both the native arc order and the named windows. Never infer the
  // duration from the percentage's position or parse the tail of a decimal.
  function percentages(text) {
    return Array.from(text.matchAll(/(?<![\d.,+\-<>≤≥])(\d+(?:[.,]\d+)?)\s*%/g),
      m => ({ index: m.index, value: Number(m[1].replace(',', '.')) }));
  }
  function readMeter() {
    const button = document.querySelector('#app-shell-sidebar button[aria-haspopup="menu"][aria-description]:has(path[stroke="var(--color-usage-meter-track)"])');
    const svg = button?.querySelector('path[stroke="var(--color-usage-meter-track)"]')?.ownerSVGElement;
    const arcs = svg?.querySelectorAll(':scope > g');
    const text = button?.getAttribute('aria-description')?.normalize('NFKC') || '';
    if (arcs?.length !== 2 || text.split('%').length !== 3 || /已用|已使用|已消耗|\b(?:used|consumed)\b/i.test(text)) return null;
    const values = percentages(text);
    const labels = Array.from(text.matchAll(/(?<![\d.])(5\s*[-‐‑–]?\s*(?:h(?:ours?|rs?)?(?![a-z])|小[时時]))|\bweek(?:ly)?\b|[周週]|(?<!\d)7\s*[-‐‑–]?\s*(?:days?\b|天)/gi),
      m => ({ index: m.index, minutes: m[1] ? 300 : 10080 }));
    if (values.length !== 2 || values.some(v => v.value > 100) ||
        labels.length !== 2 || labels[0].minutes === labels[1].minutes) return null;
    const [a, b] = labels, [x, y] = values;
    if (!(a.index < x.index && x.index < b.index && b.index < y.index) &&
        !(x.index < a.index && a.index < y.index && y.index < b.index)) return null;
    const windows = labels.map(({ minutes }, i) => ({ minutes, used: 100 - values[i].value, resetsAt: null }));
    return { button, svg, arcs, values: values.map(v => v.value), windows };
  }

  function currentWindows(now = Date.now(), meter) {
    function native() {
      const windows = (meter ?? readMeter())?.windows;
      if (!windows) return null;
      return { five: windows.find(w => w.minutes === 300), week: windows.find(w => w.minutes === 10080), at: null };
    }
    if (!liveQuota) return native();
    try { return liveQuota.currentWindows?.(now, native) ?? null; }
    catch { return null; }
  }

  function sync(quota, now = Date.now()) {
    const meter = readMeter();
    if (!meter) return clear();
    const { button, svg, arcs, values, windows } = meter;
    const active = currentWindows(now, meter);
    // Avoid annotating stale native arcs with another account's data.
    if (!active || windows.some(({ minutes, used }) => {
      const verified = minutes === 300 ? active.five : active.week;
      return !verified || Math.abs(verified.used - used) > 0.5;
    })) return clear();
    const previous = new Map(marks);
    marks.clear();
    const minimum = 100 - Math.max(active.five.used, active.week.used);
    mark(svg.parentElement, 'data-pt-meter', String(Number(minimum.toFixed(2))));
    arcs.forEach((arc, i) => mark(arc, 'data-pt-level', values[i] <= 10 ? 'critical' : values[i] <= 20 ? 'low' : 'normal'));

    const tooltip = document.getElementById(button.getAttribute('aria-describedby'));
    const menu = document.getElementById(button.getAttribute('aria-controls'));
    const lines = tooltip?.querySelectorAll('[role="tooltip"] > span > span');
    const items = menu?.querySelectorAll('[data-menu-row-content] > span:last-child');
    const rows = (lines?.length || items?.length) && nativeRows(button);
    for (const list of [lines, items]) {
      if (!list?.length) continue;
      windows.forEach(({ minutes }, i) => {
        const node = list[i];
        if (!node || !/[%％]/.test(node.textContent)) return;
        const row = rows?.[i];
        const hover = row?.hover?.text;
        const percent = percentages(String(row?.value?.text ?? '').normalize('NFKC'));
        if (typeof hover === 'string' && hover.trim() && percent.length === 1 && percent[0].value === values[i]) {
          mark(node, 'data-pt-reset', hover);
          return;
        }
        const w = active.at ? (minutes === 300 ? active.five : active.week)
          : [quota?.primary, quota?.secondary].find(w => w?.minutes === minutes);
        const matches = (!quota?.limitId || quota.limitId === 'codex') && Math.abs(100 - w?.used - values[i]) <= 0.5;
        mark(node, 'data-pt-reset', countdown(matches ? w : null, now));
      });
    }
    for (const [node, key] of previous) if (!marks.has(node)) node.removeAttribute(key);
  }
  return { currentWindows, sync, dispose() { clear(); style.remove(); } };
}
