import test from 'node:test';
import {strict as assert} from 'node:assert';
import {createSidebarMounter,probeSidebar} from '../desktop/mount-sidebar.mjs';

test('initial Studio render does not block on a large local archive and replaces loading state',async()=>{
  const gate=Promise.withResolvers(), started=Promise.withResolvers();
  const seen=[];
  let builds=0,now=Date.now();
  const mount=await createSidebarMounter({home:'/mock',now:()=>new Date(now),watch:true,offline:true,
    localHomes:async()=>['/mock'],readCodexLocale:async()=>'zh-CN',
    buildReport:async ({now})=>{builds++;started.resolve();await gate.promise;return {generatedAt:now.toISOString(),studio:{days:[]}};},
    runOnPages:async(port,fn,payload)=>{
      if(fn===probeSidebar)return [{upToDate:true}];
      seen.push(payload.report);return [{visible:true}];
    }});
  mount.warmup();await started.promise;
  await mount();assert.equal(seen.length,1);
  assert.equal(seen[0].pending,true);assert.equal(seen[0].studio.pending,true);
  now+=90000;await mount();assert.equal(builds,1);
  gate.resolve();await new Promise(resolve=>setImmediate(resolve));
  await mount();assert.equal(seen.length,2);assert.equal(seen[1].pending,undefined);assert.equal(builds,1);
  await mount();assert.equal(builds,1);
});
