// Serialized into the extension. Accept only a single local identity. Never use
// the most recently written file or an old saved route as the current chat.
export function resolveStudioThread({root,home,location:where,aliases={},rows=[],visible,known={},sessions=[]}){
  const empty={id:'',match:'',row:null};
  if(home||root.closest('[data-chatgpt-composer]'))return empty;
  const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
  function read(raw){
    if(typeof raw!=='string')return '';
    const text=raw.trim().replace(/^local:/i,'');
    if(uuid.test(text))return text.toLowerCase();
    if(/^client-new-thread:/i.test(text)&&uuid.test(text.slice(18))){
      const id=aliases[text];return uuid.test(id)?id.toLowerCase():'';
    }
    return '';
  }
  const attr=(node,key)=>node?.getAttribute(key);
  const ofRow=node=>read(attr(node,'data-app-action-sidebar-thread-id'));
  const localRows=rows.filter(r=>{
    const host=attr(r,'data-app-action-sidebar-thread-host-id');
    const kind=attr(r,'data-app-action-sidebar-thread-kind');
    return (!host||host==='local'||host==='localhost')&&(!kind||kind==='local'||kind==='codex');
  });
  const select=(id,match)=>{
    if(!id)return empty;
    const row=localRows.find(n=>ofRow(n)===id && visible(n)) ?? null;
    return {id,match,row};
  };
  const page=root.closest('[data-app-shell-active-page],[data-app-shell-shared-local-frame],main');
  const markers=['data-above-composer-conversation-id','data-codex-thread-id','data-thread-id','data-conversation-id'];
  for(const key of markers){
    const marker=root.closest('['+key+']')||root.querySelector('['+key+']');
    const v=attr(marker,key);
    if(!v)continue;
    const id=read(v);
    if(id)return select(id,v.includes('client-new-thread:')?'桌面绑定':'输入框');
    if(/^(?:local:)?client-new-thread:|^(?:chatgpt|remote|cloud):/i.test(v))return empty;
  }
  if(page){
    for(const tag of ['data-above-composer-conversation-id','data-response-annotation-conversation']){
      const list=page.querySelectorAll('['+tag+']');
      const ids=new Set();
      for(const node of list){
        if(node.closest('[inert],[hidden],[aria-hidden=true],[data-chatgpt-composer]'))continue;
        const id=read(attr(node,tag));if(id)ids.add(id);
        if(ids.size>1)break;
      }
      if(ids.size===1)return select([...ids][0],'对话区');
    }
  }
  const path=[where?.pathname||'',(where?.hash||'').replace(/^#/,'')].join('/');
  const matched=path.match(/(?:^|\/)(?:local|thread|threads|conversation|codex\/thread)\/([^/?#]+)/i);
  if(matched){
    let raw=matched[1];try{raw=decodeURIComponent(raw)}catch{}
    const route=read(raw);
    if(route)return select(route,'本地路由');
    if(/^(?:local:)?client-new-thread:/.test(raw))return empty;
  }
  for(const prop of ['active','selected']){
    const flag='data-app-action-sidebar-thread-'+prop;
    const chosen=localRows.filter(node=>attr(node,flag)==='true');
    const displayed=chosen.filter(visible);
    const usable=displayed.length?displayed:chosen;
    const ids=[...new Set(usable.map(ofRow).filter(Boolean))];
    if(ids.length===1)return select(ids[0],displayed.length?'侧栏':'已折叠侧栏');
    if(ids.length>1)return empty;
    if(usable.some(r=>/client-new-thread:/.test(attr(r,'data-app-action-sidebar-thread-id'))))return empty;
    // Only an exact, unique title on an explicitly selected local row is usable.
    if(displayed.length===1 && !attr(displayed[0],'data-app-action-sidebar-thread-id')){
      const title=attr(displayed[0],'data-app-action-sidebar-thread-title')?.trim();
      const byTitle=title && sessions.filter(s=>s.title===title);
      if(byTitle?.length===1)return {id:byTitle[0].id,match:'侧栏标题',row:displayed[0]};
    }
  }
  const exact=path.split('/').map(read).filter(id=>id&&Object.hasOwn(known,id));
  if(exact.length===1)return select(exact[0],'本地路由');
  return empty;
}
