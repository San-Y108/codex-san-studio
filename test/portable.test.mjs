import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, mkdir, writeFile, readFile, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {beginSession, readSession, stockInstalled, findApp, checkRuntime} from '../desktop/agent.mjs';
import {runStudio, summary, targetProcess} from '../desktop/daemon.mjs';
import {createSidebarMounter} from '../desktop/mount-sidebar.mjs';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(),'san test 中文 '));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
}
const app = '/Applications/Codex.app';
const active = {pid:45,hasCdp:true,cdpPort:'0'};
const report = {mounted:true,visible:true,studio:'ready',link:{
  linked:true,working:true,progress:'expanded',turns:true,tools:true,context:true,hasQuota:true,
  title:'private title',id:'private id',plan:'private task'
}};
test('runtime, macOS target selection and stock daemon guard need no real desktop',async t=>{
  assert.throws(()=>checkRuntime('22.10.0'));
  checkRuntime('24.24.0');
  const home = await fixture(t);
  assert.equal(await findApp(null,{platform:'darwin',home,check:async p=>p.startsWith(app)}),app);
  const folder = join(home,'Library/LaunchAgents');
  assert.equal(await stockInstalled('darwin',home),false);
  await mkdir(folder,{recursive:true});
  await writeFile(join(folder,'com.codex-powertools.agent.plist'),'old');
  assert.equal(await stockInstalled('darwin',home),true);
});
test('a plain running desktop is never killed, restarted, or injected into',async()=>{
  const touched=[];
  await assert.rejects(runStudio({app},{list:async()=>[{pid:1,hasCdp:false}],
    launch:()=>touched.push('launch'),mount:()=>touched.push('mount'),remove:()=>touched.push('remove')}),/自行完全退出/);
  assert.deepEqual(touched,[]);
  assert.throws(()=>targetProcess([{...active,command:'--remote-debugging-address=0.0.0.0'}]),/回环/);
  assert.throws(()=>targetProcess([active,active]),/多个/);
});
test('cold start launches once on random local port and removes only its UI on interrupt',async()=>{
  const controller = new AbortController();
  const trace = [];
  let polls = 0;
  await runStudio({app,home:'test',signal:controller.signal,log:s=>assert(!s.includes('private'))},{
    list:async()=>polls++ ? [active] : [],
    launch:async(...args)=>trace.push(args),
    mount:async values=>async port=>{
      assert.equal(values.home,'test');assert.equal(values.watch,true);
      trace.push(['mount',port]);controller.abort();return [report];
    },
    pause:async()=>{},remove:async port=>trace.push(['removed',port])
  });
  assert.deepEqual(trace,[[app,'0'],['mount',undefined],['removed',undefined]]);
});
test('already-enabled client avoids relaunch and exits on client shutdown',async()=>{
  let tries=0, mounts=0;
  await runStudio({app,log:()=>{}},{
    list:async()=>tries++ < 2 ? [{...active,cdpPort:'12345'}] : [],
    launch:()=>assert.fail('unexpected launch'),pause:async()=>{},
    mount:async()=>async port=>{assert.equal(port,'12345');mounts++;return [report];},
    remove:async()=>assert.fail('a closed client must not be contacted')
  });
  assert.equal(mounts,1);
});
test('conflicts do not dispose of existing Powertools',async()=>{
  await assert.rejects(runStudio({app,log:()=>{}},{
    list:async()=>[active],mount:async()=>async()=>[{conflict:true}],pause:async()=>{},
    remove:()=>assert.fail('removed original UI')
  }),/Powertools/);
});
test('only non-identifying status labels go to disk and only one copy may run',async t=>{
  const dir = await fixture(t);
  const current = await beginSession(dir);
  await assert.rejects(beginSession(dir),/重复启动/);
  current.record(summary([report]));
  for (let i=0; i<50 && !(await readSession(dir))?.status.includes('上下文'); i++) {
    await new Promise(r=>setTimeout(r,10));
  }
  const raw = await readFile(join(dir,'status.json'),'utf8');
  assert.doesNotMatch(raw,/private/);
  assert.match(raw,/浮窗展开/);
  await current.close();
  assert.deepEqual(await readdir(dir),[]);
});
test('live mount excludes archived account quota and only reads the selected home',async t=>{
  const dir = await fixture(t);
  const mount = await createSidebarMounter({home:dir,readCodexLocale:async()=>null,
    buildReport:async ({homes})=>{
      assert.deepEqual(homes,[dir]);
      return {generatedAt:'demo',quota:{id:'old-account'},limits:[{id:'old-account'}]};
    },runOnPages:async (_port,_fn,payload)=>{
      assert.doesNotMatch(JSON.stringify(payload),/old-account/);
      return [{visible:true}];
    }
  });
  await mount();
});
