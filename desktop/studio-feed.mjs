import {readRolloutLines} from './rollout-lines.mjs';
// Targeted metadata feed for the local desktop. Never accept a path from the renderer.
import {lstat, readdir, realpath} from 'node:fs/promises';
import {basename, join, relative, resolve, isAbsolute, sep} from 'node:path';
import {createReadStream} from 'node:fs';
import * as zlib from 'node:zlib';
import {createStudioEvents} from './studio-events.mjs';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const validId = v=>typeof v==='string' && uuid.test(v);
const label=(str,id)=>typeof str==='string' && str.trim() ? str.replace(/\s+/g,' ').trim().slice(0,85):'本地会话 · '+id.slice(-6);
const normalPath=(root,file)=>{
  const rel=relative(root,file);
  return !isAbsolute(rel) && !rel.startsWith('..'+sep) && /^(?:sessions|archived_sessions)$/.test(rel.split(sep)[0])
     && /^rollout-[\w.-]+\.jsonl(?:\.zst)?$/.test(basename(file));
};
async function dbRead(file,run) {
  if(!(await lstat(file)).isFile())return;
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(file,{readOnly:true,allowExtension:false});
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=150');
    return run(db);
  }finally{db.close();}
}
async function indexFor(home){
  const dbName=(await readdir(home)).filter(n=>/^state_\d+\.sqlite$/.test(n)).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))[0];
  const files=new Map(), sessions=[], aliases={};
  if(dbName)await dbRead(join(home,dbName),db=>{
    const cols=new Set(db.prepare('PRAGMA table_info(threads)').all().map(r=>r.name));
    const name=cols.has('name')?"COALESCE(NULLIF(name,''),title)":'title';
    const filter=cols.has('thread_source')?"AND (thread_source='user' OR thread_source IS NULL)":'';
    const rows=db.prepare("SELECT id,rollout_path,substr("+name+",1,110) AS label, updated_at FROM threads WHERE archived=0 "+filter+" ORDER BY updated_at DESC").all();
    for(const r of rows){
      if(!validId(r.id)||!r.rollout_path)continue;
      const file=resolve(home,r.rollout_path);
      if(!normalPath(home,file))continue;
      files.set(r.id,file);
      sessions.push({id:r.id,title:label(r.label,r.id),at:Number(r.updated_at)*1000});
    }
  }).catch(()=>{});
  await dbRead(join(home,'.codex-global-state.sqlite'),db=>{
    for(const r of db.prepare("SELECT value FROM settings WHERE key='client-thread-bindings-v1'").all()){
      const map=JSON.parse(r.value);
      for(const [key,id] of Object.entries(map||{})){
        if(!key.startsWith('client-new-thread:') || !validId(key.slice(18)) || !validId(id) || !files.has(id))continue;
        aliases[key]=Object.hasOwn(aliases,key)&&aliases[key]!==id ? null : id;
      }
    }
  }).catch(()=>{});
  return {files,sessions,aliases};
}

async function append(meta,path,end,compressed) {
  function line(text){
    let item;
    try { item=JSON.parse(text); } catch{return;}
    // The local id is authoritative. Some forked or restored files contain older metadata.
    if(item?.type==='session_meta') {
      meta.verified=item.payload?.id===meta.id;
      if(meta.verified)meta.events=createStudioEvents(meta.id);
    }
    if(meta.verified && item?.payload && (!item.payload.thread_id || item.payload.thread_id===meta.id))meta.events.accept(item);
  }
  const source=createReadStream(path,{start:meta.offset,end:end-1,highWaterMark:256*1024});
  let stream=source;
  if(compressed) {
    const decoder=zlib.createZstdDecompress({chunkSize:256*1024});
    source.on('error',e=>decoder.destroy(e));stream=source.pipe(decoder);
  }
  try{
    const trailing=await readRolloutLines(stream,line,{final:compressed});
    meta.offset=compressed?end:end-trailing;
  }finally{source.destroy();}
}

export async function createStudioFeed(base){
  const home=await realpath(base);
  const cached=new Map();
  let index,refreshed=0;
  async function read(id) {
    const file=index.files.get(id);
    if(!file)return null;
    const path=await realpath(file);
    if(!normalPath(home,path))return null;
    const stat=await lstat(path);
    if(!stat.isFile()||!stat.size)return null;
    const compressed=path.endsWith('.zst');
    const identity=[stat.dev,stat.ino,path].join('/');
    let meta=cached.get(id);
    if(!meta||meta.identity!==identity||stat.size<meta.size||(stat.size===meta.size && stat.mtimeMs!==meta.changed)||(compressed&&stat.size!==meta.size)){
      meta={id,identity,offset:0,verified:false};
    }
    if(meta.offset<stat.size){
      try{await append(meta,path,stat.size,compressed);}catch(error){cached.delete(id);throw error;}
      meta.changed=stat.mtimeMs;meta.size=stat.size;
      if(!meta.verified){cached.delete(id);return null;}
      meta.stats=meta.events.snapshot();
    }
    cached.delete(id);cached.set(id,meta);
    while(cached.size>5)cached.delete(cached.keys().next().value);
    return meta.stats;
  }
  return {
    async sample(ids=[]){
      const requested=[...new Set(ids.filter(validId))].slice(0,8);
      if(!index||Date.now()-refreshed>=12000||(requested.some(id=>!index.files.has(id))&&Date.now()-refreshed>=2500)){
        index=await indexFor(home);
        refreshed=Date.now();
      }
      const sessions=index.sessions.slice(0,50);
      const threads={};
      for(const id of requested){
        const stats=await read(id).catch(()=>null);
        if(!stats)continue;
        threads[id]=stats;
        if(!sessions.some(item=>item.id===id)){
          const extra=index.sessions.find(item=>item.id===id);
          if(extra)sessions.push(extra);
        }
      }
      return {threads,sessions,aliases:index.aliases};
    }
  };
}
