// Serialized on its own into the desktop renderer. Only consume the supplied turn metadata.
export function mountStudioProgress({onClose} = {}) {
  const host = document.createElement('div');
  host.id = 'codex-studio-progress';
  host.setAttribute('data-cpt-studio-progress', '');
  host.style.cssText = 'all:initial;position:fixed;z-index:35;display:none;pointer-events:none;-webkit-app-region:no-drag';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      * { box-sizing:border-box }
      [hidden] { display:none!important }
      article {
        --ink:#322e2a; --muted:#716a62; --line:#65503a20; --paper:#fffefbf5;
        --accent:#c36142; --tint:#b7523214; --shade:#4027161a;
        font:12px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
        font-variant-numeric:tabular-nums; color:var(--ink); background:var(--paper);
        border:1px solid var(--line); border-radius:14px; overflow:hidden;
        box-shadow:0 8px 28px var(--shade),0 1px 4px var(--shade);
        backdrop-filter:blur(18px) saturate(1.15); user-select:none;
      }
      article[data-dark] {
        --ink:#f4efe9; --muted:#bcb6af; --line:#fff3de20; --paper:#292826f5;
        --accent:#ee9777; --tint:#fc936f21; --shade:#0003;
      }
      article[data-wait] { --accent:#a76b12; --tint:#d890191a }
      article[data-wait][data-dark] { --accent:#f6bc62; --tint:#efaa3321 }
      header { display:flex; align-items:center; height:36px; padding:0 6px 0 10px;
        gap:2px; cursor:grab; pointer-events:auto; touch-action:none; -webkit-app-region:no-drag }
      header[data-drag] { cursor:grabbing }
      header > svg { flex:none; color:var(--muted); opacity:.56; margin-right:5px }
      b,small { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; display:block }
      b { font-weight:550 }
      header b { flex:1; min-width:0 }
      time { margin:0 4px; font-size:11px; border-radius:12px; padding:2px 6px; line-height:1.3;
        background:var(--tint); color:color-mix(in srgb,var(--accent) 76%,var(--ink)); font-weight:550 }
      button { width:23px; height:23px; flex:none; padding:0; display:grid; place-items:center;
        border:none; border-radius:6px; background:none; color:var(--muted); cursor:pointer }
      button:hover { background:var(--line); color:var(--ink) }
      button:focus-visible { outline:2px solid var(--accent); outline-offset:-1px }
      button[aria-expanded=false] svg { transform:rotate(180deg) }
      section { display:flex; gap:11px; align-items:center; border-top:1px solid var(--line); padding:11px 13px 12px }
      section > div { min-width:0 }
      section b { font-size:13px; font-weight:600 }
      small { font-size:11.5px; color:var(--muted); margin-top:2px }
      .dial { flex:none; width:36px; height:36px; color:var(--accent) }
      .dial circle:first-child { stroke:var(--tint) }
      .arc { transform-origin:center; animation:spin 1.45s linear infinite }
      [data-wait] .arc, [data-wait] .pulse, article:not([data-wait]) .pause { display:none }
      [data-wait] #phase { color:var(--accent) }
      [data-fold] header b::before { content:""; display:inline-block; vertical-align:2px;
        width:6px; height:6px; background:var(--accent); border-radius:50%; margin-right:6px }
      [data-idle] .arc,[data-idle] .pulse,.review { display:none }
      [data-idle] .review { display:block }
      [data-idle] .dial { color:var(--muted) }
      #body { overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; pointer-events:auto }
      section { gap:10px; padding:9px 12px }
      section > div { flex:1 }
      .phase-row { display:flex; align-items:center; gap:5px }
      .phase-row .count { margin-left:auto; font-size:11px; color:var(--accent) }
      .list { border-top:1px solid var(--line); padding:6px 10px }
      .list:empty { display:none }
      .list div { display:flex; align-items:center; gap:7px; min-height:23px; padding:2px 4px; border-radius:6px; font-size:11.5px }
      .list i { flex:none; text-align:center; font:600 11px/1 -apple-system,sans-serif; width:12px; color:var(--muted) }
      .list .running { background:var(--tint); color:var(--accent) }
      .list .running i { color:var(--accent) }
      .list .done i { color:#459e81 }
      .list .error i { color:#d56b50 }
      .list span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0 }
      .list em { font:inherit; font-size:11px; margin-left:auto; white-space:nowrap; color:var(--muted) }
      .list .running span { white-space:normal; overflow-wrap:anywhere; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical }
      #tools:not(:empty)::before { content:'最近工具'; display:block; color:var(--muted); font-size:10.5px; padding:0 4px 3px }
      [data-small] section { gap:7px; padding:7px 9px }
      [data-small] .dial { width:26px; height:26px }
      [data-small] .list { padding:4px 6px }
      [data-small] .list div { min-height:21px }
      [data-small] #tools::before { display:none }
      @keyframes spin { to { transform:rotate(360deg) } }
      @media(prefers-reduced-motion:reduce) { .arc { animation:none } }
      @media(forced-colors:active) { article { background:Canvas; border-color:CanvasText } }
    </style>
    <article aria-label="任务进度" lang="zh-CN">
      <header title="拖动调整位置，双击恢复默认位置">
        <svg width="8" height="14" viewBox="0 0 8 14" aria-hidden="true" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="M1.5 2h.01M6.5 2h.01M1.5 7h.01M6.5 7h.01M1.5 12h.01M6.5 12h.01"/>
        </svg>
        <b></b><time hidden aria-label="本轮耗时"></time>
        <button type="button" id="fold" aria-controls="body">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 10 4-4 4 4"/></svg>
        </button>
        <button type="button" id="close" aria-label="本轮隐藏任务进度" title="本轮隐藏任务进度">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8"/></svg>
        </button>
      </header>
      <div id="body"><section>
        <svg class="dial" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="20" cy="20" r="17"/>
          <circle class="arc" cx="20" cy="20" r="17" stroke-dasharray="38 69"/>
          <path class="pulse" d="M13 20h3l2-5 4 10 2-5h3" stroke-width="1.9"/>
          <path class="review" d="M20 11v9l6 4" stroke-width="1.9"/>
          <path class="pause" d="M17 16v8m6-8v8"/>
        </svg>
        <div><div class="phase-row"><b role="status" id="phase"></b><span class="count"></span></div><small></small></div>
      </section><div class="list" id="plan"></div><div class="list" id="tools"></div></div>
    </article>`;
  const get = selector => shadow.querySelector(selector);
  const card = get('article'), head = get('header'), title = get('header b'), clock = get('time');
  const body = get('#body'), phase = get('#phase'), detail = get('small'), fold = get('#fold');
  const closed = new Map();
  const planBox = get('#plan'), toolsBox = get('#tools'), countBox = get('.count');
  let last, pets, manual = false, active = false, observed = 0, listKey = '', actual = null;
  let runningClocks = [];
  let current, start, frame, root, timer, animation, drag, position, folded, disposed = false;
  const resize = new ResizeObserver(schedule);
  const clamp = (n, max) => Math.max(0, Math.min(n, max));
  function setText(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }
  function duration(ms) {
    if (ms < 1000) return Math.round(ms) + ' ms';
    if (ms < 60000) return +(ms / 1000).toFixed(1) + ' 秒';
    return Math.floor(ms / 60000) + ' 分 ' + Math.floor(ms / 1000 % 60) + ' 秒';
  }
  function elapsed() {
    const now = Date.now();
    for (const [node, at] of runningClocks) setText(node, duration(Math.max(0, now - at)));
    if (!start && actual == null) return;
    const seconds = Math.max(0, Math.floor((actual ?? (now - start)) / 1000));
    const digits = n => String(n).padStart(2, '0');
    const hours = Math.floor(seconds / 3600);
    setText(clock, (hours ? hours + ':' : '') + digits(Math.floor(seconds / 60) % 60) + ':' + digits(seconds % 60));
  }
  function stopClock() {
    clearInterval(timer);
    timer = undefined;
  }
  function hide() {
    stopClock();
    host.style.display = 'none';
    stopDrag();
  }
  function schedule() {
    if (disposed || !frame || animation) return;
    animation = requestAnimationFrame(layout);
  }
  function layout() {
    animation = 0;
    if (!frame?.isConnected || document.hidden || !frame.checkVisibility()) return hide();
    const box = frame.getBoundingClientRect();
    // The actual composer column stays inside split views, even when the right panel resizes.
    const left = Math.max(10, box.left), right = Math.min(window.innerWidth - 10, box.right);
    const page = root?.closest('main,[data-app-shell-active-page],[data-app-shell-shared-local-frame]');
    const paneTop = page?.getBoundingClientRect().top || 0;
    const top = Math.max(58, paneTop < box.top - 130 ? paneTop + 8 : 0);
    const petBox = pets?.isConnected && pets.checkVisibility() ? pets.getBoundingClientRect() : null;
    const limit = petBox?.height > 0 && petBox.top < box.top && petBox.bottom > box.top - 120 ? petBox.top : box.top;
    const bottom = Math.min(limit - 10, window.innerHeight - 10);
    const width = right - left, height = bottom - top;
    if (width < 166 || height < 40) return hide();
    const short = height < 96;
    const compact = short || Boolean(folded);
    card.toggleAttribute('data-small', width < 460 || height < 290);
    body.style.maxHeight = Math.floor(height - 39) + 'px';
    card.toggleAttribute('data-fold', compact);
    body.hidden = compact;
    fold.hidden = short;
    fold.title = compact ? '展开任务进度' : '收起任务进度';
    fold.setAttribute('aria-label', fold.title);
    fold.setAttribute('aria-expanded', String(!compact));
    setText(title, compact ? phase.textContent : active ? '任务进度' : '最近一轮');
    const w = Math.min(width, compact ? 206 : width < 460 ? 238 : 280);
    host.style.width = w + 'px';
    if (!host.isConnected) document.body.append(host);
    host.style.display = 'block';
    const h = host.getBoundingClientRect().height;
    if (height < h) return hide();
    const dx = width - w, dy = height - h;
    if (drag) {
      position = {
        x: dx ? clamp(drag.x - drag.offsetX - left, dx) / dx : 1,
        y: dy ? clamp(drag.y - drag.offsetY - top, dy) / dy : 0
      };
    }
    host.style.left = Math.round(left + (position?.x ?? 1) * dx) + 'px';
    host.style.top = Math.round(top + (position?.y ?? 0) * dy) + 'px';
    if (start && !timer) {
      elapsed();
      timer = setInterval(elapsed, 1000);
    } else if (!start && timer) stopClock();
  }
  function stopDrag() {
    if (!drag) return;
    const id = drag.id;
    drag = null;
    head.removeAttribute('data-drag');
    if (head.hasPointerCapture(id)) head.releasePointerCapture(id);
  }
  head.onpointerdown = e => {
    if (drag || !e.isPrimary || e.button !== 0 || e.target.closest('button')) return;
    const box = host.getBoundingClientRect();
    drag = { id:e.pointerId, x:e.clientX, y:e.clientY, offsetX:e.clientX - box.left, offsetY:e.clientY - box.top };
    head.setPointerCapture(e.pointerId);
    head.setAttribute('data-drag', '');
  };
  head.onpointermove = e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    schedule();
  };
  head.onpointerup = e => {
    if (drag?.id !== e.pointerId) return;
    cancelAnimationFrame(animation);
    layout();
    stopDrag();
  };
  head.onlostpointercapture = head.onpointercancel = stopDrag;
  head.ondblclick = e => {
    if (!e.target.closest('button')) { position = null; schedule(); }
  };
  fold.onclick = () => { folded = !body.hidden; schedule(); };
  get('#close').onclick = () => {
    manual = false;
    if (active) closed.set(current, last?.stats?.startedAt || 0);
    if (closed.size > 64) closed.delete(closed.keys().next().value);
    detach();
    onClose?.();
  };
  function detach() {
    hide();
    resize.disconnect();
    frame = root = null;
    cancelAnimationFrame(animation);
    animation = 0;
  }
  function toolLabel(name) {
    if (typeof name !== 'string' || !/^[a-zA-Z0-9_.-]{1,100}$/.test(name)) return '调用工具';
    const labels = {
      exec_command:'执行命令', exec:'执行任务', extension:'扩展调用', mcp:'使用 MCP 工具', file_change:'修改文件', apply_patch:'编辑文件', read_file:'读取文件',
      write_stdin:'终端交互', web_search:'搜索网页', web_run:'浏览网页', view_image:'查看图片',
      spawn_agent:'启动子代理', wait_agent:'等待子代理', send_message:'子代理协作',
      update_plan:'更新计划', list_agents:'检查子代理', wait:'等待工具', imagegen:'生成图片',
      web_search_exa:'搜索网页', js:'运行脚本', search:'搜索'
    };
    const key = name.split(/\.|__/).pop();
    return Object.hasOwn(labels, key) ? labels[key] : key.replaceAll('_',' ') || '调用工具';
  }
  function line(parent, text, state, value) {
    const row = document.createElement('div'), icon = document.createElement('i');
    row.className = state;
    icon.textContent = ({done:'✓', running:'●', error:'!', pending:'○', unknown:'·'})[state];
    const label = document.createElement('span'), meta = document.createElement('em');
    label.textContent = text;
    label.title = text;
    meta.textContent = value;
    row.append(icon,label,meta);
    parent.append(row);
    return meta;
  }
  function lists(plan, tools) {
    const signature = JSON.stringify([active,plan,tools]);
    if (signature === listKey) return;
    listKey = signature;
    planBox.replaceChildren();
    toolsBox.replaceChildren();
    runningClocks = [];
    // Keep the current public task surrounded by its neighbours, even on long plans.
    const index = plan.findIndex(p => ['running','in_progress'].includes(p.status));
    const offset = clamp(index < 0 ? plan.length - 3 : index - 1, Math.max(0, plan.length - 3));
    for (const item of plan.slice(offset,offset+3)) {
      const done = ['completed','complete','done'].includes(item.status);
      const live = active && ['running','in_progress'].includes(item.status);
      line(planBox, item.step, done ? 'done' : live ? 'running' : 'pending', '');
    }
    for (const tool of tools) {
      // A return timestamp is a duration boundary, not proof of success.
      const completed = ['done','complete','completed','success','finished'].includes(tool.status);
      const aborted = ['aborted','cancelled','canceled'].includes(tool.status);
      const error = aborted || ['error','failed'].includes(tool.status);
      const live = !completed && !error && active && ['running','active','in_progress','started'].includes(tool.status);
      const ms = tool.durationMs ?? (tool.doneAt >= tool.at ? tool.doneAt - tool.at : null);
      const extra = completed ? (Number.isFinite(ms) && ms >= 0 ? duration(ms) : '完成')
        : tool.status === 'returned' ? '已返回' : '未确认';
      const node = line(toolsBox, toolLabel(tool.name), error ? 'error' : live ? 'running' : completed ? 'done' : 'unknown',
        aborted ? '中断' : error ? '失败' : live ? '执行中' : extra);
      if (live && tool.at > 0) runningClocks.push([node,tool.at]);
    }
    body.scrollTop = 0;
  }
  function update(data) {
    if (disposed) return;
    const {root:parent, frame:input, petsTop, threadId, working, waiting, thinking, stats, subs, suppressed} = data;
    const now = Date.now();
    const nextActive = Boolean(working || thinking || waiting);
    const since = stats?.startedAt > 0 && stats.startedAt <= now ? stats.startedAt : 0;
    const turn = stats?.turns;
    const changed = current !== threadId;
    const nextTurn = changed || (!active && nextActive) || (since && last?.stats?.startedAt > 0 && since > last.stats.startedAt);
    if (changed) { stopDrag(); manual = false; }
    if (nextTurn) { observed = now; folded = false; body.scrollTop = 0; }
    current = threadId;
    active = nextActive;
    last = data;
    if (closed.has(current) && since) {
      const previous = closed.get(current);
      if (!previous) closed.set(current, since);
      else if (since > previous) closed.delete(current);
    }
    if (!active && !suppressed) closed.delete(current);
    if (suppressed || !input || closed.has(current) || (!active && !manual)) return detach();
    if (input !== frame || root !== parent || petsTop !== pets) {
      resize.disconnect();
      frame = input;
      root = parent;
      pets = petsTop;
      resize.observe(frame);
      if (root && root !== frame) resize.observe(root);
      if (pets) resize.observe(pets);
    }
    const recent = stats?.turnHistory?.[0];
    const summary = recent && (turn == null || turn === recent.turn) ? recent : null;
    // A native stop/thinking marker can precede the new report. Do not replay the previous turn.
    const stale = active && !since && ['complete','aborted','error'].includes(stats?.phase);
    const calls = (stale ? [] : stats?.recentTools || []).filter(tool =>
      (turn != null && tool.turn === turn || (tool.turn == null && since && tool.at >= since)) &&
      (!active || !since || tool.at >= since)).slice(0, 4);
    const actions = (stale ? [] : stats?.recentActions || []).filter(t=>t.turn===turn && (!active || !since || t.at>=since));
    const tools = actions.length ? [
      ...calls.filter(t=>t.status==='running'),
      ...actions,
      ...calls.filter(t=>t.status!=='running' && (['failed','aborted'].includes(t.status) || !/^(?:functions[.])?(?:exec|wait)$/.test(t.name)))
    ].sort((a,b)=>b.at-a.at).slice(0,4) : calls;
    const plan = (stale ? [] : stats?.plan || []).filter(p => typeof p?.step === 'string' && p.step.trim());
    const done = plan.filter(p => ['done','completed','complete'].includes(p.status)).length;
    const total = stale ? 0 : active ? stats?.turnTools : summary?.tools ?? stats?.turnTools;
    const count = Math.max(total || 0, calls.length);
    const showCount = plan.length ? done + '/' + plan.length : '';
    setText(countBox,showCount);
    countBox.title = showCount ? '已完成计划步骤' : '';
    start = active ? since || observed : 0;
    actual = !active && Number.isFinite(summary?.durationMs) && summary.durationMs >= 0 ? summary.durationMs : null;
    clock.hidden = !start && actual == null;
    const clockName = active && !since ? '开始观察后的时长' : '本轮耗时';
    clock.title = clockName;
    clock.setAttribute('aria-label', clockName);
    card.toggleAttribute('data-dark', document.documentElement.classList.contains('dark') ||
      document.documentElement.dataset.theme === 'dark' || getComputedStyle(frame).colorScheme === 'dark');
    card.toggleAttribute('data-wait', Boolean(waiting));
    card.toggleAttribute('data-idle', !active);
    const running = tools.find(t => !t.doneAt && ['running','in_progress','started','active'].includes(t.status));
    const phaseName = !active ? stats?.phase === 'aborted' ? '已中止' : stats?.phase === 'error' ? '执行异常'
      : stats?.phase === 'complete' ? '本轮已结束' : summary || count || plan.length ? '本轮记录' : '暂无本轮记录'
      : waiting ? '等待确认' : thinking ? '思考中' : running ? '正在' + toolLabel(running.name)
      : !stale && stats?.phase === 'thinking' ? '思考中' : !stale && stats?.phase === 'tool' ? '正在使用工具' : '执行中';
    setText(phase, phaseName);
    const fields = [];
    if (!stale && turn > 0) fields.push('第 ' + turn + ' 轮');
    if (active && subs > 0) fields.push('子代理 ' + subs);
    if (count) fields.push('工具 ' + count + ' 次');
    if (!active && summary?.calls > 0) fields.push('请求 ' + summary.calls + ' 次');
    if (active && !since) fields.push('从观察时计时');
    if (!fields.length && since) fields.push('开始于 ' + new Date(since).toLocaleTimeString('zh-CN',{hour12:false}));
    detail.hidden = !fields.length;
    setText(detail, fields.join(' · '));
    lists(plan, tools);
    elapsed();
    schedule();
  }
  function reveal() {
    if (disposed || !last?.frame) return false;
    closed.delete(current);
    manual = true;
    folded = false;
    update(last);
    return true;
  }
  function status() {
    return !host.isConnected || host.style.display === 'none' ? 'hidden' : body.hidden ? 'folded' : 'expanded';
  }
  window.addEventListener('resize', schedule);
  document.addEventListener('visibilitychange', schedule);
  return {
    update, reveal, status,
    dispose() {
      disposed = true;
      detach();
      window.removeEventListener('resize', schedule);
      document.removeEventListener('visibilitychange', schedule);
      closed.clear();
      last = pets = null;
      runningClocks = [];
      host.remove();
    }
  };
}
