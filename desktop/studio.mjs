// This function runs in the same renderer as the existing San Studio appearance module.
// Never read the editable text or move React-owned nodes.
export function installStudio({ view, styles, panelStyles, current, liveQuota, openTools, makeInfo, makePets, makeProgress, makeHome, resolveThread, initialFeed }) {
  const configKey='codex-san-studio.san-studio.v1';
  const prefs={enabled:true,pets:true,glass:true,home:true,progress:true};
  try {
    const saved=JSON.parse(localStorage.getItem(configKey));
    for(const key of Object.keys(prefs)) if(typeof saved?.[key]==='boolean')prefs[key]=saved[key];
  }catch{}
  const cancel=new AbortController(), events={signal:cancel.signal};
  const css=document.createElement('style');css.textContent=styles;
  const make=(name,attribute)=>{
    const el=document.createElement(name);if(attribute)el.setAttribute(attribute,'');return el;
  };
  const top=make('div','data-san-top'), bottom=make('div','data-san-bottom');
  const shell=(el,cls)=>{
    const shadow=el.attachShadow({mode:'open'}), style=make('style'), box=make('div');
    box.className=cls;style.textContent=panelStyles;shadow.append(style,box);return box;
  };
  const deck=shell(top,'top'), strip=shell(bottom,'bottom');
  const welcome=make('div'), space=make('div'), pets=make('div');
  welcome.className='home';space.className='space';pets.className='pets';
  deck.append(welcome,space,pets);
  let stopped=false, tick=0, lastSync=0, wake=0, typed=0, selected, retries=0, resumeAt=0;
  let actors,homePanel,info,progress,watch,timer,busy=false,init=false;
  const settings=view.querySelector('#studio-settings');
  const syncOptions=()=>{
    for(const input of settings?.querySelectorAll('input[data-studio]')??[]) {
      input.checked=prefs[input.dataset.studio];
      input.disabled=input.dataset.studio!=='enabled'&&!prefs.enabled;
    }
  };
  function change(name,value) {
    if(!Object.hasOwn(prefs,name))return;
    prefs[name]=value;
    if(name==='progress' && !value)override=false;
    try {localStorage.setItem(configKey,JSON.stringify(prefs));}catch{}
    syncOptions();queue();
  }
  function queue(){
    if(stopped||tick)return;
    tick=requestAnimationFrame(()=>{tick=0;safeSync(true);});
  }
  function visible(el) {
    if(!el?.isConnected || el.closest('[inert],[hidden],[aria-hidden="true"]'))return false;
    if(el.checkVisibility && !el.checkVisibility({visibilityProperty:true}))return false;
    return el.getClientRects().length>0;
  }
  const first=(base,selector)=>Array.from(base?.querySelectorAll(selector)??[]).find(visible);
  let feed=initialFeed||{}, manual='', health={}, override=false, emptyAt=0;
  function chooseSession(id){
    if(id && !feed.sessions?.some(r=>r.id===id))return;
    manual=id||'';emptyAt=Date.now();override=false;queue();
  }
  function revealProgress(){
    override=true;
    safeSync(true);
    progress?.reveal();
  }
  const rowSelector='[data-app-action-sidebar-thread-row]:is([data-app-action-sidebar-thread-active="true"],[data-app-action-sidebar-thread-selected="true"]),[data-app-action-sidebar-thread-id]:is([data-app-action-sidebar-thread-active="true"],[data-app-action-sidebar-thread-selected="true"])';
  function getTarget() {
    const rows=Array.from(document.querySelectorAll(rowSelector));
    const known=current()?.studio?.threads||{};
    const candidates=document.querySelectorAll('[data-codex-composer-root],[data-codex-composer],[data-composer-placement],[data-composer-surface-variant]');
    for(const el of candidates) {
      if(el.closest('[data-chatgpt-composer],[data-comment-layout],[data-composer-appearance=discussion],[role=dialog],[data-composer-surface-variant=inline]'))continue;
      const root=el.closest('[data-codex-composer-root]')||el.closest('[data-composer-placement]')||el.closest('form')||el;
      const placement=root.dataset.composerPlacement||root.closest('[data-composer-placement]')?.dataset.composerPlacement||root.querySelector('[data-composer-placement]')?.dataset.composerPlacement;
      if(placement && !['home','thread','conversation','chat'].includes(placement))continue;
      const codex=root.hasAttribute('data-codex-composer-root')||root.matches('[data-codex-composer]')||root.querySelector('[data-codex-composer]');
      const home=placement==='home';
      const binding=resolveThread({root,home,location,aliases:feed.aliases,rows,visible,known,sessions:feed.sessions});
      if(!codex && !(placement==='thread' && binding.id))continue;
      const editor=first(root,'[data-codex-composer][contenteditable=true],[data-composer-markdown],.ProseMirror[contenteditable=true],textarea:not([hidden])') ||
        first(root,'[data-codex-composer]') || (root.matches('[data-codex-composer]')&&visible(root)?root:null);
      if(!editor||editor.closest('[data-chatgpt-composer]'))continue;
      const column=editor.closest('[data-composer-surface-variant]')||editor.closest('[data-composer-body]')||root;
      const frame=editor.closest('[class*="ComposerSurface-"],[class*="DefaultSurface-"]') || column;
      if(frame.clientWidth<200||frame===editor || frame.isContentEditable || !root.contains(frame))continue;
      const vertical=node=>{
        if(!node||node.isContentEditable||node.matches('textarea,input,button'))return false;
        const flow=getComputedStyle(node);
        return flow.display==='block' || (flow.display.includes('flex') && flow.flexDirection==='column');
      };
      let layout=column.contains(frame)?column:frame;
      while(layout!==root && layout.parentElement!==root && root.contains(layout.parentElement) && !vertical(layout.parentElement))layout=layout.parentElement;
      const external=layout!==root && root.contains(layout.parentElement) && vertical(layout.parentElement);
      if(!external&&!vertical(layout))continue;
      return {root,frame,column,editor,home,layout,external,...binding};
    }
  }
  function quotas(){
    let live;
    try { live=liveQuota.currentWindows?.(); }catch{}
    // Same native two-arc meter as quota-ring.mjs. Never infer a window from old session logs.
    const button=document.querySelector('#app-shell-sidebar button[aria-description][aria-haspopup=menu]:has(path[stroke="var(--color-usage-meter-track)"])');
    const values=Array.from(button?.getAttribute('aria-description')?.matchAll(/(\d+)\s*[%％]/g)??[],m=>Number(m[1]));
    if(values.length!==2||values.some(v=>v>100)||button.querySelectorAll('svg > g').length!==2)return live||{};
    const pick=(key,i,minutes)=>{
      const w=live?.[key];
      return w && Math.round(100-w.used)===values[i]?w:{minutes,used:100-values[i],resetsAt:null};
    };
    const five=pick('five',0,300),week=pick('week',1,10080);
    return {five,week,at:five===live?.five && week===live?.week ? live.at : null};
  }
  const stopSel='button:is([data-testid="stop-button"],[aria-label="Stop"],[aria-label="Stop generating"],[aria-label="Stop response"],[aria-label="停止"],[aria-label="停止生成"],[aria-label="停止回复"]),button.size-token-button-composer.bg-neutral-solid.text-neutral-solid';
  const sendSel='button:is([data-testid="send-button"],[aria-label="Send"],[aria-label="Send message"],[aria-label="发送"],[aria-label="发送消息"],[type="submit"]):not([data-composer-voice-start],[data-dictation-button])';
  function unshift(btn){
    if(!btn)return;
    btn.removeAttribute('data-san-shift');btn.style.removeProperty('--san-dx');btn.style.removeProperty('--san-dy');
  }
  // Home has either an absolute wrapper or a rail in normal flow above the editor.
  // Keep the original buttons, refs, popovers and keyboard navigation in React.
  let workspace;
  function clearWorkspace(){
    if(!workspace)return;
    const {bar,host}=workspace;
    watch?.unobserve(bar);
    bar.removeAttribute('data-san-workspace');
    host.removeAttribute('data-san-rail-host');
    host.removeAttribute('data-san-rail-anchor');
    for(const name of ['--san-rail-y','--san-rail-end'])bar.style.removeProperty(name);
    deck.removeAttribute('data-workspace');
    deck.style.removeProperty('--san-rail-space');
    workspace=null;
  }
  function placeWorkspace(hit,reservePets){
    const {root,column,frame,home}=hit;
    if(!home){clearWorkspace();return;}
    const rail=first(root,'[data-composer-utility-rail]:has([data-composer-navigation-target="workspace-project"])') ||
      first(root,'[data-composer-utility-bar-scroll-area]:has([data-composer-navigation-target="workspace-project"])');
    const direct=rail?.closest('[data-composer-rail]');
    const inline=direct?.parentElement===root;
    let bar=inline ? direct : rail;
    while(!inline && bar && bar!==root && bar!==column && getComputedStyle(bar).position!=='absolute')bar=bar.parentElement;
    const host=inline ? root : bar?.offsetParent;
    if(!bar || bar===root || bar===column || !host || !root.contains(host) ||
        bar.contains(hit.editor) || bar.querySelectorAll('[data-composer-rail-item]').length>1){
      clearWorkspace();return;
    }
    if(workspace?.bar!==bar || workspace.host!==host){
      clearWorkspace();
      workspace={bar,host};
      watch.observe(bar);
      if(inline && getComputedStyle(host).position==='static')host.setAttribute('data-san-rail-anchor','');
      host.setAttribute('data-san-rail-host','');
      bar.setAttribute('data-san-workspace','');
      deck.setAttribute('data-workspace','');
    }
    function px(el,key,value){
      const v=Math.round(value)+'px';
      if(el.style.getPropertyValue(key)!==v)el.style.setProperty(key,v);
    }
    const stack=reservePets && Math.min(frame.clientWidth,host.clientWidth)<610;
    const petHeight=reservePets ? Math.ceil(60*(innerHeight<580?.73:1)) : 0;
    px(bar,'--san-rail-end',reservePets&&!stack ? 296 : 0);
    const h=bar.offsetHeight || 44;
    const gap=stack ? petHeight+8 : 8;
    px(deck,'--san-rail-space',Math.max(petHeight,h+gap+6));
    // The home layout can wrap the Studio header inside the native column.
    // Use the bottom of our header, so collapsing the chart and toggling
    // model views never leaves the picker above the greeting.
    const boundary=top.getBoundingClientRect().bottom;
    const scale=host.offsetHeight ? host.getBoundingClientRect().height/host.offsetHeight : 1;
    if(scale>0)px(bar,'--san-rail-y',(boundary-host.getBoundingClientRect().top)/scale-host.clientTop-h-gap);
  }
  function resetFrame(){
    clearWorkspace();
    if(!selected)return;
    const {root,frame,glass,action}=selected;
    root.removeAttribute('data-san-composer');root.removeAttribute('data-san-night');
    frame.removeAttribute('data-san-split');glass?.removeAttribute('data-san-glass');
    action?.removeAttribute('data-san-action');unshift(action);
    watch?.disconnect();selected=null;
  }
  function detach(){
    resetFrame();
    top.remove();bottom.remove();info?.close();
    document.body.removeAttribute('data-san-active');
    if(!pets.hidden)pets.hidden=true;
    actors?.update({});progress?.update({suppressed:true});
  }
  // A multiline native editor has an independent footer. Keep the one real submit
  // control in its React tree and relocate it only when the new hit target is clear.
  function placeAction({action,glass,frame,split,home},blocked){
    if(!action)return;
    if(!split||blocked||!action.matches(':enabled')||!frame.contains(action))return unshift(action);
    const rect=glass.getBoundingClientRect(),from=action.getBoundingClientRect();

    // Layout rectangles use viewport pixels, CSS translations use local pixels.
    const zoom=action.currentCSSZoom||1;
    if(rect.width<350*zoom || from.width>44*zoom || from.height>44*zoom || rect.height<from.height+4*zoom || !from.width)return unshift(action);
    const x=rect.right-(home?21:23)*zoom,y=rect.bottom-(home?27:26)*zoom;
    const covers=document.elementFromPoint(x,y);
    if(!covers||(!action.contains(covers)&&!glass.contains(covers))||
       (!action.contains(covers)&&covers.closest('button,a,[role=button]')))return unshift(action);
    const dx=+(parseFloat(action.style.getPropertyValue('--san-dx'))||0);
    const dy=+(parseFloat(action.style.getPropertyValue('--san-dy'))||0);
    const nx=Math.round((x-from.left-from.width/2)/zoom+dx),ny=Math.round((y-from.top-from.height/2)/zoom+dy);
    if(Math.abs(nx)>120||Math.abs(ny)>120)return unshift(action);
    if(nx!==dx || ny!==dy || !action.hasAttribute('data-san-shift')){
      action.style.setProperty('--san-dx',nx+'px');action.style.setProperty('--san-dy',ny+'px');
      action.setAttribute('data-san-shift','');
      if(!action.contains(document.elementFromPoint(x,y)))unshift(action);
    }
  }
  function setHidden(node,value) {if(node.hidden!==value)node.hidden=value;}
  function sync(){
    if(!prefs.enabled || document.hidden || view.host.isConnected) {
      if(selected)detach();
      return;
    }
    const hit=getTarget();
    if(!hit){if(selected)detach();return;}
    const {frame,root,editor,home,id,row,match}=hit;
    const stop=first(root,stopSel);
    const action=prefs.glass?(stop || first(root,sendSel)||first(root,'button:not([data-composer-voice-start],[data-dictation-button],[aria-haspopup]):has(> svg.icon-primary-action):not([aria-label*="voice" i],[aria-label*="语音"])')):null;
    const input=editor.closest('[class*="MultilineInput-"],[data-composer-input-layout=multiline],[data-composer-input]');
    const multi=input?.closest('[class*="MultilineInput-"]')||input;
    const split=Boolean(prefs.glass && (action || home) && multi && multi!==editor && multi!==frame && frame.contains(multi) &&
      (!action || !multi.contains(action)) && !multi.isContentEditable && !multi.closest('[data-composer-layout=single-line]') &&
      !frame.querySelector('[data-visible-attachments],[data-composer-expanded=true]') &&
      frame.querySelector('[data-composer-trailing-controls],[class*="ComposerLayoutFooter-"],[data-composer-footer-responsive]'));
    const glass=prefs.glass?(split?multi:frame):null;
    const dark=document.documentElement.classList.contains('dark') || document.documentElement.dataset.theme==='dark' || getComputedStyle(frame).colorScheme==='dark';
    if(selected?.root!==root||selected.frame!==frame||selected.glass!==glass||selected.action!==action||selected.home!==home||selected.id!==id){
      const changed=selected?.id!==id;
      if(changed){
        if(selected?.id && id)info.close();
        typed=0;manual='';override=false;emptyAt=Date.now();
      }
      resetFrame();
      selected={...hit,glass,split,action};
      root.setAttribute('data-san-composer','');
      glass?.setAttribute('data-san-glass','');
      frame.toggleAttribute('data-san-split',split);
      watch.observe(frame);
      watch.observe(top);
      if(glass&&glass!==frame)watch.observe(glass);
    }
    document.body.toggleAttribute('data-san-active',true);
    root.toggleAttribute('data-san-night',dark);
    for(const el of [top,bottom])el.toggleAttribute('data-san-night',dark);
    const kind=stop?'stop':'send';
    if(action && action.dataset.sanAction!==kind)action.dataset.sanAction=kind;
    // Place our sibling elements in the vertical compositor, outside the native surface.
    const {layout,external}=hit;
    if(external) {
      if(layout.previousElementSibling!==top)layout.before(top);
      if(layout.nextElementSibling!==bottom)layout.after(bottom);
    }else{
      if(layout.firstElementChild!==top)layout.prepend(top);
      if(layout.lastElementChild!==bottom)layout.append(bottom);
    }
    const overlay=first(document,'[role=listbox],[role=menu],[role=dialog][aria-modal=true],[data-testid=slash-command-menu],[data-composer-dropdown-viewport]');
    const blocked=Boolean(overlay||first(root,'[aria-expanded=true][aria-haspopup],[data-queued-message],[data-composer-expanded=true]'));
    const activeReport=current();
    const lookup=key=>{
      if(!key)return null;
      const historical=activeReport.studio?.threads?.[key];
      const live=feed.threads?.[key];
      return live ? {...live, subs:historical?.subs||0}:historical||null;
    };
    const stats=lookup(id);
    const panelId=manual||id, panelStats=manual?lookup(manual):stats;
    const panelSession=feed.sessions?.find(s=>s.id===panelId);
    const panelTitle=panelSession?.title || activeReport.threads?.[panelId]?.title;
    const watchStats=Boolean(id && stats?.startedAt && stats.at>=stats.startedAt && Date.now()-stats.at<180000 &&
      !['error','aborted','complete'].includes(stats.phase));
    const status=first(row,'[role=status][aria-label]');
    const waiting=Boolean(first(row,'.text-chart-green span.truncate,button.rounded-full.overflow-hidden > span.truncate,span.rounded-full.overflow-hidden > span.truncate') ||
      first(root,'[data-testid=approval-request],[data-testid=permission-request]'));
    const indicator='[data-sidebar-indicator=working],[data-sidebar-indicator=thinking]';
    const marker=row?.matches(indicator)?row:first(row,indicator);
    const nativeThinking=Boolean(/思考|thinking|reasoning/i.test(status?.getAttribute('aria-label')||'') ||
      marker?.dataset.sidebarIndicator==='thinking'||first(root,'[data-thinking=true],[data-status=thinking]'));
    const thinking=Boolean(!home&&!waiting&&(nativeThinking||(watchStats && stats?.phase==='thinking')));
    const working=Boolean(!home&&!waiting&&(thinking||stop||status||marker||watchStats));
    const subs=working?stats?.subs||0:0;
    const error=Boolean(first(row,'[data-status=error],[data-state=error]') || (!working&&stats?.phase==='error'&&Date.now()-stats?.at<5000));
    const width=frame.clientWidth;
    const showHome=home&&prefs.home;
    setHidden(welcome,!showHome);
    if(showHome){
      homePanel??=makeHome(welcome);
      homePanel.update({studio:activeReport.studio,compact:innerHeight<680 || width<490});
    }
    top.toggleAttribute('data-san-overview',showHome && !!welcome.querySelector('.home-panel:not([hidden])'));
    const showPets=prefs.pets && !blocked && innerHeight>390;
    setHidden(pets,!showPets);
    setHidden(top,!showHome&&!showPets&&!home);
    placeWorkspace(hit,prefs.pets && innerHeight>390);
    setHidden(top,!showHome&&!showPets&&!workspace);
    if(showPets){
      actors??=makePets(pets);
      deck.style.setProperty('--pet-scale',String(Math.min(1,(width-10)/280,innerHeight<580?.73:1)));
    }
    actors?.update({working,thinking,waiting,error,typing:Date.now()-typed<1600,threadId:id,subs});
    const awaiting=Boolean(!panelStats && panelId && Date.now()-emptyAt<4500);
    info.update({id:panelId,top,frame,title:panelTitle,match:manual?'手动查看':match,manual:Boolean(manual),
      pending:awaiting||(!panelStats && !feed.sessions?.length && activeReport.pending),
      sessions:feed.sessions||[],stats:panelStats,quotas:quotas(),subs:manual?panelStats?.subs||0:subs,
      dark,row:manual?null:row,home:home&&!manual,liveAt:panelStats?.at,
      stamp:panelStats?.at||activeReport.generatedAt,partial:!feed.threads?.[panelId]&&activeReport.partial});
    const preview=Boolean(override && manual && manual!==id);
    const modal=Boolean(first(document,'[role=dialog][aria-modal=true]'));
    progress.update({root,frame,petsTop:showPets?top:null,threadId:preview?panelId:id,
      working:!preview&&working,thinking:!preview&&thinking,waiting:!preview&&waiting,
      stats:preview?panelStats:stats,subs:preview?panelStats?.subs:subs,
      suppressed:(!prefs.progress&&!override)||modal||info.open});
    health={id,manual,match,home,working,thinking,active:watchStats,
      workspace:!!workspace,
      linked:Boolean(id && feed.threads?.[id]),hasStats:!!stats,context:Boolean(stats?.context?.window),
      tools:Boolean(stats?.recentTools?.length),turns:Boolean(stats?.turnHistory?.length),
      hasQuota:Boolean(quotas().five||quotas().week)};
    placeAction(selected,blocked);
  }
  function safeSync(force=false){
    if(stopped||busy||!init||Date.now()<resumeAt)return;
    if(!force&&performance.now()-lastSync<70){if(!wake)wake=setTimeout(()=>{wake=0;queue();},80);return;}
    busy=true;lastSync=performance.now();
    try{sync();retries=0;resumeAt=0;}catch(e){
      resumeAt=Date.now()+Math.min(30000,500*2**Math.min(6,retries++));
      if(retries<=2)console.warn('Studio component will retry',e?.name);
      detach();
    }finally{busy=false;}
  }
  function dispose(){
    stopped=true;
    clearInterval(timer);clearTimeout(wake);cancelAnimationFrame(tick);
    cancel.abort();watch?.disconnect();detach();
    actors?.dispose();homePanel?.dispose();info?.dispose();progress?.dispose();css.remove();
  }
  function attach(){
    if(init)return;
    try {
      document.head.append(css);
      init=true;
      watch=new ResizeObserver(queue);
      info=makeInfo({bottom:strip,styles:panelStyles,openTools,preferences:prefs,change,closeMenus:queue,chooseSession,revealProgress});
      progress=makeProgress({onClose:()=>{override=false;}});
      syncOptions();
      settings?.addEventListener('change',e=>{
        if(e.target.matches('[data-studio]'))change(e.target.dataset.studio,e.target.checked);
      },events);
      document.addEventListener('input',e=>{if(selected?.root.contains(e.target)){typed=Date.now();queue();}}, {...events,capture:true});
      document.addEventListener('visibilitychange',queue,events);
      window.addEventListener('resize',queue,events);
      timer=setInterval(()=>{if(!document.hidden && prefs.enabled)safeSync(true);},1300);
      safeSync(true);
    } catch(e) {dispose();throw e;}
  }
  return {attach,sync:safeSync,dispose,
    setFeed(value){if(value){feed=value;safeSync(true);}},
    link:()=>selected && bottom.isConnected?{...health,progress:progress?.status?.()||'hidden'}:{},
    status:()=>stopped||retries?'degraded':!prefs.enabled?'off':selected && bottom.isConnected?'ready':'waiting'
  };
}
