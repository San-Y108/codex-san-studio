// Offline component integration test. No real client, conversations or account data.
import { chromium } from 'playwright';
import { createSidebarMounter } from '../desktop/mount-sidebar.mjs';
import { buildReport } from '../desktop/report.mjs';
import { strict as assert } from 'node:assert';
import { tmpdir } from 'node:os';
import { mkdtemp, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
const showcase=process.argv.includes('--showcase') ? await import('./showcase.mjs') : null;
const dir=await mkdtemp(join(tmpdir(),'studio-fixture-'));
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
const page=await browser.newPage({viewport:{width:1050,height:840},deviceScaleFactor:showcase?2:1.5,locale:'zh-CN',timezoneId:'UTC',offline:true});
page.setDefaultTimeout(3600);
const errors=[];
page.on('pageerror',e=>{console.log(e.message,e.stack?.slice(0,600));errors.push(e.message)});
page.on('console',ev=>{if(ev.type()==='warning'){errors.push(ev.text());console.log(ev.text())}});
const id='12345678-1234-1234-1234-123456789012';
const report=await buildReport({home:dir});
const now=showcase?.sampleTime ?? Date.now();
const localDay=ms=>new Date(ms).toISOString().slice(0,10);
report.studio={threads:{[id]:{context:{used:33220,window:258000,at:now},total:1567730,input:1330000,cached:1160000,output:237730,turns:7,calls:19,tools:12,turnTools:3,startedAt:now-54000,at:now,history:[{at:now,total:53240,input:52000,cached:46000,output:1240,model:'Codex'}],lastTool:'exec_command',model:'Codex'}},
ranges:{0:{sessions:214,peakHour:14,model:'Codex'},30:{sessions:42,peakHour:23,model:'Codex'},7:{sessions:9,peakHour:0,model:'Codex'}},
days:Array.from({length:182},(_,i)=>{
  const total=3200+((i*i*49+i*27+9)%193)**2*23;
  return {date:localDay(now-(181-i)*86400000),calls:Math.ceil(total/22000),total,models:{Codex:total}};
}).filter((_,i)=>i%13!==1 && (i%7<5 || i%11<4))};
await showcase?.prepare(page,report,id);
await page.setContent('<!doctype html><html lang="zh-CN"><head><style>'+
  '*{box-sizing:border-box}body{margin:0;font:14px -apple-system,sans-serif;color:#282523;background:#fffeff}.dark{color-scheme:dark}.dark body{background:#191919;color:#eee}#app-shell-sidebar{position:absolute;left:0;top:0;width:100px;display:flex;flex-direction:column;opacity:0;pointer-events:none}main{width:100%;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:end;padding:18px 20px 29px}form{display:flex;flex-direction:column;width:100%;max-width:820px}button{font:inherit;background:transparent;border:none;color:inherit;cursor:pointer}button[type=submit]{width:30px;height:30px;background:black;display:grid;place-items:center;border-radius:100%}.ComposerLayoutRoot-test,.ComposerSurface-test{display:flex;flex-direction:column;position:relative}.ComposerSurface-test{background:#ddd;border:1px solid #bbb;border-radius:30px}.MultilineInput-test{padding:10px}.ProseMirror{padding:11px 7px;outline:none;font-size:15px;color:#92898a}.ComposerLayoutFooter-test{display:flex;align-items:center;justify-content:space-between;color:inherit;padding:0 2px;font-size:13px}.ComposerLayoutFooter-test>div{display:flex;align-items:center;gap:12px}.sample{font-size:11px;opacity:.55;position:fixed;top:16px;left:22px}.compact .ComposerLayoutFooter-test{gap:5px}.compact .extra{display:none}'+
  '</style></head><body><div data-app-shell-workspace><aside id="app-shell-sidebar"><button data-sidebar-destination="builtin:sites">Sites</button><div style="height:20px" data-app-action-sidebar-thread-active="true" data-app-action-sidebar-thread-row data-app-action-sidebar-thread-id="'+id+'"></div><button aria-description="5h 68% weekly 42%" aria-haspopup="menu"><span><svg><g><path stroke="var(--color-usage-meter-track)"></path></g><g></g></svg></span></button></aside><main data-app-shell-active-page><span class="sample">组件测试 · 示例数据</span>'+
  '<form data-codex-composer-root data-composer-placement="thread"><div data-composer-surface-variant="default" class="ComposerLayoutRoot-test"><div class="ComposerSurface-test" data-composer-layout="multiline"><div class="MultilineInput-test"><div data-composer-input-layout="multiline"><div data-codex-composer data-composer-markdown class="ProseMirror" contenteditable="true">描述任务或提出问题</div></div></div>'+
  '<div class="ComposerLayoutFooter-test" data-composer-footer-responsive><div data-composer-leading-controls><button type=button aria-label="附件">＋</button><span>本机 ⌄</span><span class="extra">默认权限 ⌄</span></div><div data-composer-trailing-controls><span>Codex ⌄</span><span data-composer-navigation-target="reasoning">高 ⌄</span><button type="submit" aria-label="发送"><svg width="15" height="15"></svg></button></div></div></div></div></form></main></div></body></html>');
await page.evaluate(()=>{const f=document.querySelector('form');window.submits=0;f.addEventListener('submit',e=>{e.preventDefault();window.submits++});window.original=document.querySelector('[contenteditable]')});
const gate=Promise.withResolvers();
const mount=await createSidebarMounter({watch:true,offline:true,
  home:dir,localHomes:async()=>[dir],readCodexLocale:async()=>'zh-CN',buildReport:async()=>{await gate.promise;return report;},
  runOnPages:async(port,fn,payload,helpers)=>{
    const args=[JSON.stringify(payload),...helpers.map(f=>f.toString())];
    return [await page.evaluate('('+fn.toString()+')('+args.join(',')+')')];
  }
});
mount.warmup();
const early=await mount('offline');
assert(early[0].mounted && early[0].studioPending && early[0].studio==='ready');
gate.resolve();await page.waitForTimeout(100);
const results=await mount('offline');
assert(!results[0].studioPending);
console.log('mount fixture',results[0]?.mounted);assert.equal(results[0]?.studio,'ready');
const wait=async()=>{await page.waitForTimeout(230)};
const visible=async sel=>assert(await page.locator(sel).first().isVisible(),sel);
const shot=async(name,y=0,height=840)=>{
  if(process.env.STUDIO_SHOTS)await page.screenshot({path:join(process.env.STUDIO_SHOTS,name+'.png'),clip:{x:0,y,width:page.viewportSize().width,height},animations:'disabled'});
};
await wait();
await visible('[data-san-top] .ag-cs-crab');
assert.equal(await page.locator('.ag-cs-companion').count(),4);
await visible('[data-san-bottom] .bar');
assert.match(await page.locator('.bar').innerText(),/68%/);
assert.match(await page.locator('.bar').innerText(),/87%/);
// The two native arcs can appear in either order. Both readouts must preserve
// the decimal part, including when the client uses a full-width percent sign.
const describeMeter=async text=>{
  await page.locator('#app-shell-sidebar button[aria-description]').evaluate((el,text)=>{
    el.setAttribute('aria-description',text);
    window.dispatchEvent(new Event('resize'));
  },text);
  await wait();
};
await describeMeter('周剩余 42.7％，5 小时剩余 68.5%');
assert.match(await page.locator('.bar').innerText(),/5h\s*68\.5%\s*周\s*42\.7%/);
await page.locator('.bar [data-page=quota]').click();
await wait();
assert.match(await page.locator('.panel').innerText(),/68\.5%[\s\S]*42\.7%/);
await page.keyboard.press('Escape');
await describeMeter('5h 68% weekly 42%');
await page.locator('[data-page=context]').first().click();
await wait();await visible('.panel');
assert(await page.evaluate(()=>document.querySelector('#san-studio-telemetry').getBoundingClientRect().bottom < document.querySelector('[data-san-glass]').getBoundingClientRect().top));
assert.match(await page.locator('.panel').innerText(),/224,780/);
await shot('studio-context',135,705);
const context=await showcase?.panel(page);
await page.locator('.tabbar [data-page=tools]').click();
assert.match(await page.locator('.panel').innerText(),/12/);
if(showcase)await showcase.details(page,context,await showcase.panel(page));
await page.locator('.tabbar [data-page=quota]').click();
assert.match(await page.locator('.panel').innerText(),/42%/);
await page.keyboard.press('Escape');
assert(!await page.locator('.panel').count());
const action=page.locator('form button[type=submit]');
assert(await action.getAttribute('data-san-shift')!==null);
await action.click();
assert.equal(await page.evaluate(()=>window.submits),1);
await page.evaluate(()=>{const a=document.querySelector('form button[type=submit]');a.setAttribute('aria-label','停止');a.dataset.testid='stop-button';});
await wait();await visible('#codex-studio-progress');
await shot('studio-active');
await showcase?.hero(page);
// doneAt only means a response arrived. Neither a failed call nor an
// unverified response should appear with a green success icon.
const publishStats=async stats=>{
  await page.evaluate(({id,stats})=>window[Symbol.for('codex-san-studio.sidebar')]
    .studioSetFeed({threads:stats?{[id]:stats}:{}}),{id,stats});
  await wait();
};
await publishStats({...report.studio.threads[id],plan:[],recentActions:[],recentTools:[
  {name:'update_plan',status:'failed',turn:7,at:now-1500,doneAt:now-1400},
  {name:'exec_command',status:'returned',turn:7,at:now-900,doneAt:now-800}
]});
const card=page.locator('#codex-studio-progress');
assert.match(await card.locator('#tools .error').innerText(),/失败/);
assert.match(await card.locator('#tools .unknown').innerText(),/已返回/);
assert.equal(await card.locator('#tools .done, #plan > *').count(),0);
await publishStats(null);
await page.locator('#codex-studio-progress #fold').click();
await page.locator('#codex-studio-progress #close').click();
await wait();assert(!await page.locator('#codex-studio-progress').isVisible());
await page.locator('.bar [data-page=tools]').click();
await page.locator('.progress-link').click();await wait();await visible('#codex-studio-progress');
const toggleProgress=async()=>{
  await page.locator('.bar [data-page=prefs]').click();
  await page.locator('[data-setting=progress]').click();
  await page.keyboard.press('Escape');await wait();
};
await toggleProgress();
assert(!await page.locator('#codex-studio-progress').isVisible(),'manual preview respects a subsequent disable');
await toggleProgress();await visible('#codex-studio-progress');
await page.locator('#codex-studio-progress #close').click();await wait();
await page.evaluate(()=>{const l=document.createElement('div');l.setAttribute('role','listbox');l.style.height='40px';l.id='choices';document.body.append(l)});
await wait();assert(!await page.locator('[data-san-top]').isVisible());
await page.evaluate(()=>{document.querySelector('#choices').remove();const a=document.querySelector('form button[type=submit]');delete a.dataset.testid;a.setAttribute('aria-label','发送');document.querySelector('form').dataset.composerPlacement='home'});
// Codex renders this rail outside the normal flow. The original buttons must
// stay clickable, including when the chart is folded or the editor is narrow.
await page.evaluate(()=>{
  const native=document.createElement('div');
  native.id='utility';
  native.dataset.responsiveHomeUtilityBar='';
  native.style.cssText='position:absolute;inset: auto 0 100%';
  native.innerHTML='<div data-composer-rail><div data-composer-utility-rail data-composer-rail-item style="margin-inline:6px;padding:7px 8px;background:#ad9c8118"><div data-composer-utility-bar-scroll-area role="group" style="display:flex;align-items:center;gap:7px;height:26px;font-size:13px;white-space:nowrap;overflow:auto"><button type="button" data-composer-navigation-target="run-location"><svg viewBox="0 0 24 24" width="16" height="16" style="vertical-align:middle" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M1 17h22v2H1z"/></svg> 此计算机</button><button type="button" data-composer-navigation-target="workspace-project"><svg viewBox="0 0 24 24" width="16" height="16" style="vertical-align:middle" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 18V6q0-2 2-2h6l2 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM2 10h20"/></svg> 示例项目</button></div></div></div>';
  document.querySelector('.ComposerLayoutRoot-test').prepend(native);
  window.picker=native.querySelector('[data-composer-navigation-target=workspace-project]');
  window.picks=0;
  window.picker.onclick=()=>window.picks++;
  window.dispatchEvent(new Event('resize'));
});
const checkRail=async narrow=>{
  await wait();
  const box=async selector=>page.locator(selector).first().boundingBox();
  const [heading,rail,surface,actors]=await Promise.all(['.greeting','#utility[data-san-workspace]','.ComposerSurface-test','.pets'].map(box));
  assert(rail && rail.y>=heading.y+heading.height,'rail is below home heading');
  assert(rail.y+rail.height<=surface.y+1,'rail does not cover the native surface');
  if(narrow)assert(rail.y+rail.height<=actors.y+16,'stacked pickers above pets');
  else assert(rail.x+rail.width<=actors.x && surface.y-rail.y-rail.height<10,'desktop picker shares row with pets');
  await page.locator('[data-composer-navigation-target=workspace-project]').click({timeout:2200});
  assert(await page.evaluate(()=>window.picker===document.querySelector('[data-composer-navigation-target=workspace-project]')));
};
await checkRail(false);
await wait();await visible('.greeting');await visible('.heat');
const bounds=selector=>page.locator(selector).first().boundingBox();
await page.mouse.move(5,5);
const topY=Math.max(0,Math.floor((await bounds('[data-san-top]')).y)-20);
await shot('studio-home',topY,840-topY);
const panel=await bounds('.home-panel'), square=await bounds('.heat i');
const nativeFrame=await bounds('.ComposerSurface-test');
assert(Math.abs(panel.width-nativeFrame.width)<2 && Math.abs(panel.x-nativeFrame.x)<2);
const metricsBox=await bounds('.grid'), heatBox=await bounds('.heat');
assert(metricsBox.x+metricsBox.width+12<=heatBox.x && panel.height<224);
assert(Math.abs(metricsBox.y-heatBox.y)<1);
assert.equal(await page.locator('.grid .cell').count(),6);
assert.equal(await page.locator('.cell').count(),6);
assert.equal(await page.locator('.heat i').count(),182);
assert(Math.abs(square.width-square.height)<.1 && square.width>14);
assert.equal((await bounds('[data-san-glass]')).height,54);
for(const key of ['workspace-project','run-location']){
  const chip=await bounds('[data-composer-navigation-target='+key+']');
  assert.equal(chip.height,28);
  assert(chip.y>panel.y+panel.height && chip.width<170);
}
const choose=async (i,count,peak,sessions)=>{
  await page.locator('.toolbar button').nth(i).click();
  assert.equal(await page.locator('.heat i').count(),count);
  assert(Math.abs((await bounds('.heat')).width-heatBox.width)<1);
  assert.equal(await page.locator('.cell b').first().textContent(),sessions);
  assert.equal(await page.locator('.cell b').nth(4).textContent(),peak);
  assert(Math.abs((await bounds('.home-panel')).height-panel.height)<1);
};
await choose(4,7,'00:00–01:00','9');
await choose(3,30,'23:00–00:00','42');
await choose(2,182,'14:00–15:00','214');
await page.locator('.bar [data-page=tools]').click();
assert((await bounds('.panel')).x>=nativeFrame.x-1,'left-side panel stays inside the composer column');
assert.equal(await page.locator('.progress-link').count(),0,'no empty task preview on a fresh home');
await page.keyboard.press('Escape');
await page.locator('form').evaluate(el=>el.style.zoom='1.1');await wait();
const scaledAction=await bounds('[data-san-action]'),scaledInput=await bounds('[data-san-glass]');
assert(Math.abs(scaledAction.y+scaledAction.height/2-scaledInput.y-scaledInput.height/2)<1);
assert(Math.abs(scaledInput.x+scaledInput.width-scaledAction.x-scaledAction.width/2-21*1.1)<1);
await page.locator('form').evaluate(el=>el.style.removeProperty('zoom'));await wait();
await showcase?.home(page);
// The real home view includes a title and a scroll container above the editor.
// At 820 x 730 with the sidebar open the composer is only 528 CSS pixels wide.
{
  const layout=await page.evaluateHandle(()=>{
    const main=document.querySelector('main'), form=main.querySelector('form');
    const title=document.createElement('div');
    title.className='GreetingRegion-test';
    title.innerHTML='<div class="Greeting-test"><div style="display:flex;align-items:center"><button data-testid="home-icon">◇</button><span class="heading-xl">准备做点什么？</span></div></div>';
    main.prepend(title);
    form.classList.add('ComposerRegion-test');
    const style=document.createElement('style');
    style.textContent='main{position:fixed;inset:46px 0 0 260px;min-height:0;width:auto;overflow:auto;justify-content:flex-start;padding:6px 16px 16px} main > *{flex:none} .ComposerLayoutFooter-test{margin-bottom:35px}';
    document.head.append(style);
    return {restore(){title.remove();style.remove();form.classList.remove('ComposerRegion-test')}};
  });
  const checkFooter=async(width,height)=>{
    await page.setViewportSize({width,height});
    await wait();
    const [bar,glass,heat,rail,pets]=await Promise.all(['.bar','[data-san-glass]','.heat','#utility','.pets'].map(bounds));
    const pageTop=await page.locator('main').evaluate(main=>main.scrollTop);
    console.log('home layout',width,height,'bar bottom',Math.ceil(bar.y+bar.height),'heat',heat?.height);
    if(process.env.STUDIO_SHOTS && await page.locator('.heat i').count()===182)await page.screenshot({path:join(process.env.STUDIO_SHOTS,'home-'+width+'x'+height+'.png'),animations:'disabled',scale:'css'});
    assert.equal(pageTop,0,'the user should not have to scroll the home page');
    assert(bar.y+bar.height<=height-8,'full status bar visible on first screen');
    assert(bar.y>=glass.y+glass.height && rail.y+rail.height<=glass.y);
    assert(rail.x+rail.width<=pets.x || rail.y+rail.height<=pets.y+16);
    if(heat){
      const panel=await bounds('.home-panel');
      assert(heat.y+heat.height<=panel.y+panel.height+1,'heatmap stays inside the panel');
      assert(rail.y>=panel.y+panel.height);
    }
  };
  await checkFooter(820,730);
  await page.locator('.toolbar button').nth(3).click();
  await checkFooter(820,730);
  assert.equal(await page.locator('.heat i').count(),30);
  await page.locator('.toolbar button').nth(2).click();
  await checkFooter(796,680);
  await checkFooter(900,720);
  await checkFooter(896,786);
  await checkFooter(740,630);
  await page.locator('.greeting').click();
  await checkFooter(740,630);
  await page.locator('.greeting').click();
  await checkFooter(960,780);
  await layout.evaluate(f=>f.restore());
  await layout.dispose();
  await page.setViewportSize({width:1050,height:840});
  await wait();
}

// Some Codex builds put a relative rail directly in the block composer root.
// The first menu trigger has no navigation target, and the second is wrapped.
{
  const fixture=await page.evaluateHandle(()=>{
    const root=document.querySelector('form'), original=document.querySelector('#utility');
    const input=root.querySelector('[data-composer-input-layout=multiline]');
    original.remove();
    root.style.display='block';
    input.style.paddingTop='14px';
    const rail=document.createElement('div');
    rail.id='relative-rail';
    rail.dataset.composerRail='';
    rail.dataset.composerRailPlacement='above';
    rail.style.cssText='position:relative;margin:0 13px -20px;padding-bottom:16px';
    rail.innerHTML=`<div data-composer-utility-rail data-composer-rail-item><div><div>
      <div data-composer-footer-responsive style="padding:6px 0">
        <div data-composer-utility-bar-scroll-area style="overflow:auto">
          <div class="flex" style="display:flex;align-items:center;gap:4px">
            <button type="button" aria-haspopup="menu"><span data-composer-dropdown-foreground>此计算机</span></button>
            <div data-clear-selector-available><button type="button" data-composer-navigation-target="workspace-project">
              <span class="ComposerDropdownLabelText-test"><span style="--footer-collapsed-display:none;display:var(--footer-collapsed-display)">
                <span data-tooltip-overflow-target>示例项目</span>
              </span></span>
            </button></div>
          </div>
        </div>
      </div>
    </div></div></div>`;
    const clicks=[0,0];
    rail.querySelectorAll('button').forEach((button,i)=>button.onclick=()=>clicks[i]++);
    root.prepend(rail);
    return {rail,clicks,restore(){
      rail.remove();
      root.style.removeProperty('display');
      input.style.removeProperty('padding-top');
      root.querySelector('.ComposerLayoutRoot-test').prepend(original);
    }};
  });
  const buttons=page.locator('#relative-rail button');
  for(const step of [0,1,2]){
    if(step)await page.locator('.greeting').click();
    const expanded=step!==1;
    await wait();
    assert.equal(await page.locator('.heat').isVisible(),expanded);
    const [device,project,glass,pets,anchor]=await Promise.all([
      buttons.nth(0).boundingBox(),buttons.nth(1).boundingBox(),bounds('[data-san-glass]'),
      bounds('.pets'),bounds(expanded?'.home-panel':'.greeting')
    ]);
    assert.equal(glass.height,54);
    await visible('#relative-rail [data-tooltip-overflow-target]');
    assert.equal(project.y,device.y);
    assert.equal(project.x-device.x-device.width,8);
    assert(project.y>=anchor.y+anchor.height && project.x+project.width<=pets.x,'relative rail clears header and pets');
    assert(Math.abs(glass.y-project.y-project.height-8)<=1.5,'picker gap includes the fixture surface border');
    for(const box of [device,project])assert.equal(box.height,28);
    assert(await buttons.evaluateAll(nodes=>nodes.every(button=>{
      const css=getComputedStyle(button);
      return css.backgroundColor.includes('255, 255, 255') && css.borderTopWidth==='1px' && css.borderTopStyle==='solid';
    })),'both native menu buttons have white fill and an outline');
    for(const button of [buttons.nth(0),buttons.nth(1)])await button.click({timeout:2200});
  }
  assert.deepEqual(await fixture.evaluate(f=>f.clicks),[3,3]);
  await fixture.evaluate(({rail})=>rail.insertAdjacentHTML('beforeend','<div data-composer-rail-item>Additional item</div>'));
  await wait();
  assert.equal(await page.locator('[data-san-workspace]').count(),0,'leave a multi-item native rail in place');
  assert.equal(await fixture.evaluate(({rail})=>getComputedStyle(rail).position),'relative');
  await fixture.evaluate(f=>f.restore());
  await fixture.dispose();
  await wait();
}
await page.locator('.greeting').click();assert(!await page.locator('.heat').isVisible());
await checkRail(false);
// Some builds lay out the Studio siblings inside a relative flex column.
await page.evaluate(()=>{
  document.querySelector('form').style.display='grid';
  document.querySelector('#utility').style.inset='100% 0 auto';
  const scroll=document.querySelector('[data-composer-utility-bar-scroll-area]');
  const inner=document.createElement('div'), outer=document.createElement('div');
  inner.style.cssText='display:flex;align-items:center;padding:2px;gap:3px';
  outer.style.cssText='padding:6px 0';
  inner.append(...scroll.children);scroll.append(inner);
  scroll.replaceWith(outer);outer.append(scroll);
  window.dispatchEvent(new Event('resize'));
});
await checkRail(false);
await page.setViewportSize({width:430,height:825});
await checkRail(true);
await shot('studio-rail-narrow',410,415);
await page.evaluate(()=>{
  const text=document.createElement('span');
  text.textContent='Long sample folder '.repeat(8);
  window.picker.lastChild.replaceWith(text);
  document.documentElement.classList.add('dark');
  const btn=document.querySelector('form button[type=submit]');
  btn.dataset.composerVoiceStart='';
  btn.setAttribute('aria-label','语音');
  window.dispatchEvent(new Event('resize'));
});
await wait();
assert.equal(await page.locator('[data-san-action]').count(),0);
assert.equal((await bounds('[data-san-glass]')).height,54);
assert(await page.evaluate(()=>window.picker.lastChild.scrollWidth>window.picker.lastChild.clientWidth &&
  window.picker.getBoundingClientRect().right<=document.querySelector('#utility').getBoundingClientRect().right+1));
await page.locator('.greeting').click();await wait();
await visible('.heat');
assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
const mobileGrid=await bounds('.grid'), mobileHeat=await bounds('.heat');
assert(mobileGrid.y+mobileGrid.height<mobileHeat.y);
await shot('studio-home-dark',110,715);
await page.locator('.greeting').click();
await page.evaluate(()=>{
  window.picker.lastChild.replaceWith('示例项目');
  document.documentElement.classList.remove('dark');
  const btn=document.querySelector('form button[type=submit]');
  delete btn.dataset.composerVoiceStart;
  btn.setAttribute('aria-label','发送');
  window.original.innerHTML='first line<br>second line<br>third line';
  window.dispatchEvent(new Event('resize'));
});
await wait();
assert((await bounds('[data-san-glass]')).height>=74);
assert(await action.getAttribute('data-san-shift')!==null);
await page.evaluate(()=>{window.original.textContent='描述任务或提出问题';});
await page.evaluate(()=>{document.querySelector('form').style.display='flex';});
await page.setViewportSize({width:1050,height:840});
await wait();
await page.locator('.greeting').click();await page.locator('.toolbar button').nth(1).click();await visible('.home-models');
await page.evaluate(()=>{document.querySelector('form').dataset.composerPlacement='thread';document.documentElement.classList.add('dark','compact');});
await page.setViewportSize({width:398,height:710});await wait();
assert.equal(await page.locator('[data-san-workspace]').count(),0);
assert.equal(await page.evaluate(()=>window.picks),4);
await page.locator('#utility').evaluate(el=>el.remove());
await shot('studio-narrow',480,230);
assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
await page.locator('.bar [data-page=prefs]').click();
await page.locator('[data-setting=pets]').click();await wait();
assert(!await page.locator('[data-san-top]').isVisible());
await page.locator('[data-setting=pets]').click();await wait();await visible('[data-san-top]');
await page.keyboard.press('Escape');
await page.evaluate(()=>{document.querySelector('form').setAttribute('data-chatgpt-composer','');document.querySelector('form').classList.add('other')});
await wait();assert.equal(await page.locator('[data-san-top]').count(),0);
await page.evaluate(()=>{document.querySelector('form').removeAttribute('data-chatgpt-composer');document.querySelector('form').classList.remove('other')});
await wait();await visible('[data-san-top]');
await page.evaluate(()=>{const c=document.querySelector('form'); c.querySelector('.ComposerSurface-test').dataset.composerLayout='single-line'; c.classList.add('single')});
await wait();assert(await action.getAttribute('data-san-shift')===null);
await page.evaluate(()=>{const api=window[Symbol.for('codex-san-studio.sidebar')]; if(api.studioStatus()!=='ready')throw Error('Studio readiness');api.dispose()});
assert(await page.evaluate(()=>window.original===document.querySelector('[contenteditable]') && !document.querySelector('[data-san-glass],[data-san-composer],[data-san-top],[data-san-bottom],[data-san-shift],#san-studio-telemetry,#codex-studio-progress') && window.submits===1));
assert.deepEqual(errors,[]);
console.log('PASS: offline injection, original editor and send hit target, avatar count, overlays, quotas, menu avoidance, home, responsive, toggles, exclusion and cleanup');
}finally{await browser.close();await rmdir(dir);}
