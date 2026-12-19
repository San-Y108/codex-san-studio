// Isolated from the editor. Buttons never submit the host form.
export function mountStudioInfo({ bottom, styles, openTools, preferences, change, closeMenus, chooseSession, revealProgress }) {
  const make = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const fmt = n => Number.isFinite(n) ? n.toLocaleString('zh-CN') : '—';
  const short = n => {
    if (!Number.isFinite(n)) return '—';
    const i = Math.min(3, Math.max(0, Math.floor(Math.log10(Math.max(1,n))/3)));
    return i ? +(n/1000**i).toFixed(n/1000**i < 100 ? 1 : 0)+['','K','M','B'][i] : String(n);
  };
  const date = ms => new Date(ms).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
  const percent = n => n > 0 && n < 1 ? '<1%' : n > 99 && n < 100 ? '>99%' : Math.round(n)+'%';
  const quotaPercent = n => n > 0 && n < .01 ? '<0.01%' : n > 99.99 && n < 100 ? '>99.99%' : Number(n.toFixed(2))+'%';
  const level = value => value <= 10 ? 'low' : value <= 25 ? 'warn' : 'ok';
  const button = (text, click, cls) => {
    const el = make('button',cls,text);
    el.type='button'; el.addEventListener('click', e => { e.stopPropagation(); click(el); });
    return el;
  };
  const icons = {
    book:'M4 3h12a3 3 0 0 1 3 3v15H6a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2 M3 18a3 3 0 0 1 3-3h13M8 7h6M8 10h4',
    activity:'M2 12h5l3-9 4 18 3-9h5',
    clock:'M12 3a9 9 0 1 0 .01 0M12 7v5l3 2',
    close:'M6 6l12 12M18 6 6 18', prefs:'M3 7h3m4 0h11M3 17h11m4 0h3M6 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0'
  };
  function icon(name) {
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
    for (const [attr,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',
      'stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))
      svg.setAttribute(attr,value);
    path.setAttribute('d',icons[name]);svg.append(path);return svg;
  }
  const bar=make('div','bar');
  bottom.append(bar);
  const overlay=make('div');
  overlay.id='san-studio-telemetry';
  overlay.style.cssText='position:fixed;pointer-events:none;z-index:58;-webkit-app-region:no-drag';
  const shadow=overlay.attachShadow({mode:'open'});
  const sheet=make('style','',styles);
  const panel=make('div','panel');
  panel.setAttribute('role','dialog');panel.setAttribute('aria-label','会话与用量');
  const header=make('div','wrap'), tabs=make('div','tabbar'), content=make('div','details'), footer=make('footer','row');
  const cross=button('',()=>close(true));cross.setAttribute('aria-label','关闭');cross.append(icon('close'));
  header.append(make('h3','','会话与用量'),cross);
  const updated=make('span');
  footer.append(updated,button('打开 San Studio ↗',()=>{close();openTools('overview')}));
  let data={}, tab='', key='', anchor, slotKey='', picking=false, pickerKey='';
  const localTabs=['context','session','tools'];
  const identity=make('div','identity'), label=make('span','session-label'), title=make('b','session-title');
  const picker=make('section','session-picker'), choices=make('div','session-choices');
  const toggle=button('切换',()=>setPicking(!picking),'session-toggle');
  toggle.setAttribute('aria-label','选择要查看统计的本机会话');
  const reset=button('恢复自动',()=>select(''),'session-auto');
  const about=make('small','','本机最近会话 · 仅切换统计，不切换聊天');
  choices.setAttribute('role','group');choices.setAttribute('aria-label','本机最近会话');
  picker.append(about,choices);identity.append(label,title,reset,toggle);
  panel.append(header,tabs,identity,picker,content,footer);shadow.append(sheet,panel);
  const clock=ms=>ms?new Date(ms).toLocaleTimeString('zh-CN',{hour12:false}):'—';
  const duration=ms=>!Number.isFinite(ms)||ms<0?'—':ms<1000?fmt(ms)+' 毫秒':+(ms/1000).toFixed(2)+' 秒';
  const sessionName=s=>String(s?.title||'').trim() || (s?.id?'会话 · '+s.id.slice(-8):'');
  function select(id) {
    setPicking(false);
    chooseSession?.(id);
    toggle.focus({preventScroll:true});
  }
  function setPicking(open) {
    picking=open;
    picker.hidden=!open;
    toggle.textContent=open?'收起':'切换';
    toggle.setAttribute('aria-expanded',String(open));
    if(open) {
      // Keep the order frozen while a user chooses, even if live timestamps advance.
      const rows=data.sessions||[];
      const signature=JSON.stringify([data.id,rows]);
      if(signature!==pickerKey) {
        const items=rows.map(s=>{
          const el=button('',()=>select(s.id),'session-choice');
          el.dataset.sessionId=s.id;
          el.setAttribute('aria-pressed',String(s.id===data.id));
          const name=sessionName(s);
          el.title=name;
          el.append(make('span','',name),make('small','',s.at?date(s.at):s.id.slice(-8)));
          return el;
        });
        choices.replaceChildren(...items);
        choices.scrollTop=0;
        pickerKey=signature;
      }
    }
    position();
  }
  function updateIdentity(fresh) {
    const local=localTabs.includes(tab);
    identity.hidden=!local;
    if(!local) {picker.hidden=true;picking=false;return;}
    const selectable=Boolean(chooseSession && data.sessions?.length);
    const name=sessionName(data.title?data:data.sessions?.find(s=>s.id===data.id)||data);
    label.textContent=data.manual?'手动查看':data.match||'自动';
    label.classList.toggle('manual',!!data.manual);
    title.textContent=name || (data.pending?'正在载入':data.home?'新会话':'未识别当前会话');
    title.title=title.textContent;
    reset.hidden=!data.manual;
    toggle.hidden=!selectable;
    if(fresh||!selectable||(!data.stats&&!data.pending&&!picking&&pickerKey==='')) {
      setPicking(selectable && !data.stats && !data.pending && !data.home);
    }
  }
  const labels={context:'上下文',session:'会话',tools:'工具',quota:'额度',prefs:'外观'};
  for(const [id,text] of Object.entries(labels)) {
    const node=button(text,()=>show(id));node.dataset.page=id;tabs.append(node);
  }
  function position() {
    if (!overlay.isConnected) return;
    const a=(anchor?.isConnected ? anchor : bar).getBoundingClientRect();
    // Keep left-side panels out of the workspace sidebar when there is room.
    const frame=data.frame?.getBoundingClientRect();
    const left=frame && frame.width>=panel.offsetWidth ? Math.max(10,frame.left) : 10;
    const x=Math.min(innerWidth-10-panel.offsetWidth,Math.max(left,a.right-panel.offsetWidth));
    const edge=(data.top?.hidden?data.frame:data.top)?.getBoundingClientRect()?.top;
    const above=Math.min(a.top,edge>220?edge:a.top)-12, below=innerHeight-a.bottom-12;
    const belowAnchor=above<220 && below>above;
    panel.style.maxHeight=Math.min(480,Math.max(90,belowAnchor?below:above)-8)+'px';
    overlay.style.left=x+'px';
    overlay.style.top=Math.max(6,belowAnchor?a.bottom+10:above-panel.offsetHeight)+'px';
  }
  function close(focus=false) {
    if (!tab) return;
    overlay.remove(); tab=''; key='';picking=false;pickerKey='';
    anchor?.setAttribute('aria-expanded','false');
    if(focus && anchor?.isConnected) anchor.focus({preventScroll:true});
    anchor=null; closeMenus?.();
  }
  function show(id,source) {
    if(source && tab===id && overlay.isConnected) return close(true);
    if(source) {anchor?.setAttribute('aria-expanded','false');anchor=source; anchor.setAttribute('aria-expanded','true');}
    tab=id; key='';
    if (!overlay.isConnected) document.body.append(overlay);
    render(true);position();
    if(source) tabs.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    closeMenus?.();
  }
  const onOutside=e=>{if(tab && !e.composedPath().includes(overlay) && !e.composedPath().includes(bar))close()};
  const escape=e=>{if(tab && e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true)}};
  document.addEventListener('pointerdown',onOutside,true);
  document.addEventListener('keydown',escape,true);
  const line=(name,value)=>{const el=make('div','line');el.append(make('span','',name),make('b','',value));return el};
  function meter(name,rem,cls,formatPercent=percent) {
    const section=make('div','quota '+cls), row=make('div','row'), track=make('div','meter'), val=make('i');
    row.append(make('b','',name),make('span','num',formatPercent(rem)));
    val.style.width=rem+'%';track.append(val);section.append(row,track);content.append(section);return section;
  }
  function render(fresh=false) {
    if(!tab) return;
    const {stats:s,ctx,quotas:q,home,partial,stamp,liveAt,subs}=data;
    const local=localTabs.includes(tab);
    const signature=JSON.stringify([tab,local?[data.id,s,data.pending,data.manual,subs,home,!!data.row]:tab==='quota'?[q,Math.floor(Date.now()/60000)]:preferences]);
    const time=local&&liveAt?liveAt:stamp;
    updated.textContent=(partial?'部分数据 · ':'')+(tab==='quota' ? (q.at?'更新于 '+date(q.at):'当前客户端') :
      local&&data.pending&&!s?'正在载入':time?'本地统计 · '+date(time):'本地统计');
    updateIdentity(fresh);
    if(!fresh && signature===key)return;
    key=signature;
    const oldFocus=shadow.activeElement?.dataset.setting;
    const scroll=fresh?0:content.scrollTop;
    const saved=new Map();
    if(!fresh)for(const el of content.querySelectorAll('[data-scroll]'))saved.set(el.dataset.scroll,el.scrollTop);
    for(const node of tabs.children)node.setAttribute('aria-pressed',String(node.dataset.page===tab));
    const note=text=>content.append(make('p','',text));
    content.replaceChildren();
    if(tab==='tools' && revealProgress && (!home || s)) {
      const actions=make('div','tools progress-action');
      actions.append(button('查看任务浮窗',()=>{close();revealProgress();},'progress-link'));
      if(data.manual)actions.append(make('small','','查看所选会话的记录'));
      content.append(actions);
    }
    const section=(name,cls)=>{
      const el=make('div','history '+cls);
      el.dataset.scroll=cls;
      content.append(make('small','notice',name),el);
      return el;
    };
    const detail=(text,value,hint,meta)=>{
      const row=make('div','record');
      row.append(make('b','',text),make('span','',value),make('small','',hint),make('small','',meta));
      return row;
    };
    if(local && data.pending && !s) {
      note('正在汇总本地会话用量，完成后会自动显示。');
    } else if(local && !s) {
      note(home?'新对话还没有用量记录。':data.id?'本地还没有这条会话的统计。':'未能自动匹配当前聊天。');
      if(!data.sessions?.length)note('暂无可选的本机会话。新记录同步后会自动显示。');
      else if(!picking)note('点击「切换」可查看本机最近会话的统计。');
    } else if(tab==='context') {
      const c=s?.context;
      if(ctx) {
        meter('上下文预计剩余',ctx.percent,ctx.percent<=25?level(ctx.percent):'');
        content.append(line('已占用',fmt(ctx.used)+' / '+fmt(ctx.window)),line('预计可用',fmt(ctx.free)+' tokens'));
      } else if(Number.isFinite(c?.used)) {
        content.append(line('已占用',fmt(c.used)+' tokens'));
        note('未记录窗口大小，暂时无法估算剩余比例。');
      } else note('尚无该会话的有效上下文快照。');
      if(c) {
        content.append(make('small','notice','最近一次请求'+(c.at?' · '+date(c.at):'')));
        if(Number.isFinite(c.input))content.append(line('输入（含缓存）',fmt(c.input)));
        if(Number.isFinite(c.cached))content.append(line('其中缓存命中',fmt(c.cached)));
        if(Number.isFinite(c.output))content.append(line('输出',fmt(c.output)));
      }
      const actions=make('div','tools');
      const copied=make('small','notice','需要压缩时，先复制命令，再在支持该命令的 Codex 输入框中确认。');
      if(!home&&!data.manual)actions.append(button('复制 /compact',async()=>{
        try {await navigator.clipboard.writeText('/compact');copied.textContent='已复制 /compact，尚未发送。';}
        catch {copied.textContent='请手动输入 /compact。';}
      }));
      actions.append(button('查看本会话用量',()=>show('session')));
      content.append(actions);
      if(ctx)note('按最近一次模型请求的原始窗口估算，未扣除系统预留和未发送的草稿。');
      if(!home&&!data.manual)content.append(copied);
    } else if(tab==='session') {
      if(s.model)content.append(line('最近模型',s.model));
      if(s.total>0 || s.calls>0) {
        content.append(line('累计 Token',fmt(s.total)),line('输入 / 输出',fmt(s.input)+' / '+fmt(s.output)));
        if(s.input>0&&Number.isFinite(s.cached))content.append(line('缓存命中',percent(Math.min(100,s.cached/s.input*100))));
      }else note('尚无模型用量记录。');
      if(s.turns)content.append(line('轮次',fmt(s.turns)));
      if(s.calls)content.append(line('模型调用',fmt(s.calls)));
      if(s.turnHistory?.length) {
        const list=section('最近轮次 · 按时间倒序','turns');
        for(const t of s.turnHistory){
          const label=Number.isFinite(t.turn)?'第 '+fmt(t.turn)+' 轮':'轮次记录';
          list.append(detail(label+' · '+(t.at?date(t.at):'—'),duration(t.durationMs),
            '请求 '+fmt(t.calls)+' · 工具 '+fmt(t.tools),'总计 '+short(t.total)+' · 输出 '+short(t.output)));
        }
      }
      if(s.history?.length) {
        const history=section('最近模型调用 · 输入 / 输出','requests');
        for(const h of s.history){
          const row=make('div','line');
          row.append(make('span','',date(h.at)),make('span','',h.model),make('b','',short(h.input)+' / '+short(h.output)));history.append(row);
        }
      }
      const actions=make('div','tools');
      actions.append(button('全部请求记录 ↗',()=>{close();openTools('requests')}));
      if(!data.manual && data.row?.isConnected)actions.append(button('在侧栏定位',()=>{
        const row=data.row;close();if(!row?.isConnected)return;
        row.scrollIntoView({block:'nearest',inline:'nearest'});
        row.animate?.([{outline:'2px solid #d97757'},{outline:'2px solid transparent'}],{duration:1500});
      }));
      content.append(actions);
    } else if(tab==='tools') {
      const actions=s.recentActions||[];
      if(Number.isFinite(s.tools))content.append(line('会话顶层调用',fmt(s.tools)));
      const hasTurn=!!s.startedAt || s.turnTools>0;
      if(hasTurn)content.append(line('当前轮工具调用',fmt(s.turnTools)));
      if(subs)content.append(line('活跃子智能体',fmt(subs)));
      const recent=s.recentTools?.slice(0,20)||[];
      if(!recent.length && s.lastTool)content.append(line('最近工具',s.lastTool));
      if(!recent.length && !actions.length && !s.tools && !s.lastTool)note('这条会话尚无工具调用记录。');
      if(actions.length){
        const list=section('实际操作 · 按时间倒序','actual-tools');
        const labels={exec_command:'执行命令',view_image:'查看图片',mcp:'MCP 工具',extension:'扩展调用',web_search:'搜索网页',apply_patch:'修改文件',file_change:'文件变更'};
        for(const a of actions){
          const state=({completed:'完成',failed:'失败',running:'进行中',aborted:'中断'})[a.status]||'已记录';
          const row=detail(Object.hasOwn(labels,a.name)?labels[a.name]:a.name,state,
            clock(a.at)+(a.turn?' · 第 '+fmt(a.turn)+' 轮':''),duration(a.durationMs));
          row.dataset.status=a.status;list.append(row);
        }
      }
      if(recent.length){
        const list=section('最近 '+recent.length+' 次顶层调用 · 一次可含多项操作','recent-tools');
        const statuses={running:'进行中',completed:'完成',returned:'已返回',failed:'失败',aborted:'中断',unknown:'未记录状态'};
        for(const t of recent) {
          const status=Object.hasOwn(statuses,t.status)?t.status:'unknown';
          const ms=t.durationMs??(t.doneAt&&t.at?t.doneAt-t.at:null);
          const when=t.at?clock(t.at):'—';
          const row=detail(t.name||'未命名工具',statuses[status],when+(t.turn?' · 第 '+fmt(t.turn)+' 轮':''),duration(ms));
          row.dataset.status=status;
          if(t.at)row.title=date(t.at)+(t.doneAt?' 至 '+date(t.doneAt):'');
          list.append(row);
        }
        if(recent.some(t=>t.status==='returned'))note('“已返回”表示收到工具响应，尚未确认操作是否成功。');
      }
      const names=Object.keys(s.toolCounts||{}).sort((a,b)=>s.toolCounts[b]-s.toolCounts[a]);
      if(names.length) {
        const inTurn=!!(hasTurn && s.turnToolCounts);
        const list=section(inTurn?'按工具分类 · 本轮 / 会话合计':'按工具分类 · 会话合计','tool-counts');
        for(const name of names){
          const count=inTurn?fmt(s.turnToolCounts[name]??0)+' / ':'';
          list.append(line(name,count+fmt(s.toolCounts[name])));
        }
      }
      const last=s.lastTurn;
      if(last?.durationMs>0)content.append(line('上轮耗时',duration(last.durationMs)));
      if(last?.ttftMs>=0 && Number.isFinite(last.ttftMs))content.append(line('上轮首个 Token',duration(last.ttftMs)));
      if(last?.durationMs>0 && last.output>0){
        content.append(line('上轮平均输出',(last.output*1000/last.durationMs).toFixed(1)+' tok/s'));
        note('整轮均值包含工具执行和等待时间。');
      }
    } else if(tab==='quota') {
      if(!q.five && !q.week)note('当前账号的 Codex 额度尚未同步。可以从客户端用量菜单查看。');
      for(const [name,w] of [['5 小时',q.five],['每周',q.week]]) {
        if(!w)continue;
        const rem=100-w.used;
        const section=meter(name+'额度剩余',rem,level(rem),quotaPercent);
        if(w.resetsAt) {
          const min=Math.ceil((w.resetsAt*1000-Date.now())/60000);
          const dur=min>0?[(min>=1440?Math.floor(min/1440)+' 天 ':''),(min>=60?Math.floor(min%1440/60)+' 小时 ':''),min%60+' 分钟'].join(''):'待刷新';
          section.append(line('重置时间',date(w.resetsAt*1000)),line('距重置',dur));
        }else section.append(make('small','','重置时间尚未同步'));
      }
      if(q.at && Date.now()-q.at>300000)note('以上为客户端最近的额度快照，可能有延迟。');
    } else {
      for(const [name,text] of Object.entries({pets:'五个角色',glass:'玻璃输入框和发送键',progress:'任务进度浮窗',home:'个性化首页'})){
        const el=button('',()=>change(name,!preferences[name]),'setting');
        el.dataset.setting=name;el.setAttribute('aria-pressed',String(preferences[name]));
        el.append(make('span','',text),make('b','',preferences[name]?'开':'关'));content.append(el);
      }
      note('在 San Studio 的设置页可关闭整个个性化界面，恢复原生输入框。');
    }
    content.scrollTop=scroll;
    for(const el of content.querySelectorAll('[data-scroll]'))el.scrollTop=saved.get(el.dataset.scroll)||0;
    if(oldFocus)content.querySelector('[data-setting="'+oldFocus+'"]')?.focus({preventScroll:true});
    position();
  }
  function update(next) {
    const changed=next.id!==data.id || !!next.manual!==!!data.manual || (data.pending&&!next.pending&&!picking);
    const c=next.stats?.context;
    const free=c?.window>0 && Number.isFinite(c.used)?Math.max(0,c.window-c.used):null;
    const ctx=free===null?null:{...c,free,percent:free*100/c.window};
    data={quotas:{},...next,ctx};
    overlay.toggleAttribute('data-san-night',!!next.dark);
    const {stats:s,quotas:q,home}=data;
    const sig=JSON.stringify([next.id,ctx?.percent,s?.total,s?.turns,s?.cached,s?.tools,next.manual,q.five?.used,q.week?.used,home]);
    if(sig!==slotKey) {
      slotKey=sig;bar.replaceChildren();
      const item=(name,title,cls,group=bar)=>{
        const el=button('',node=>show(name,node),cls);el.title=title;el.dataset.page=name;el.setAttribute('aria-label',title);el.setAttribute('aria-expanded','false');group.append(el);return el;
      };
      const session=item('session','会话用量与记录','stat');
      session.append(icon('book'),...(data.manual?[make('span','manual','手动')]:[]),make('span','',s?.turns ? fmt(s.turns)+' 轮':'会话'));
      if(s?.total)session.append(make('span','medium','· '+short(s.total)+' tok'));
      if(s?.input>0 && Number.isFinite(s.cached))session.append(make('span','wide','· '+percent(Math.min(100,s.cached/s.input*100))+' 缓存'));
      const tools=item('tools','工具调用和耗时','narrow');
      tools.append(icon('activity'));
      if(s?.tools)tools.append(make('span','wide',fmt(s.tools)+' 次'));
      else if(home)tools.append(make('span','medium','工具'));
      const group=make('div','key');bar.append(group);
      const context=item('context',ctx?'上下文预计剩余 '+percent(ctx.percent):'上下文管理','stat tiny',group);
      if(ctx) {
        const ring=make('i','ring '+(ctx.percent<=25?level(ctx.percent):''));
        ring.style.setProperty('--p',ctx.percent+'%');
        context.append(ring,make('span','medium','上下文'),make('b','',percent(ctx.percent)));
      }else context.append(make('span','','上下文'));
      const quota=item('quota','当前账号额度与重置时间','stat',group);
      if(!q.five && !q.week) quota.append(icon('clock'),make('span','','额度'));
      for(const [label,w] of [['5h',q.five],['周',q.week]]){
        if(!w)continue;
        const left=100-w.used;
        quota.append(make('span','',label),make('b',level(left),quotaPercent(left)));
      }
      item('prefs','个性化外观','',group).append(icon('prefs'));
      if(tab){anchor=bar.querySelector('[data-page="'+tab+'"]');anchor?.setAttribute('aria-expanded','true');}
    }
    if(tab){render(changed);position();}
  }
  return {update,close,get open(){return Boolean(tab)},dispose(){
    close();bar.remove();document.removeEventListener('pointerdown',onOutside,true);document.removeEventListener('keydown',escape,true);
  }};
}
