// Optional documentation artwork, built with the same offline fixture as the UI test.
// Run from the project root with: node scripts/studio-smoke.mjs --showcase
import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const assets = new URL('../docs/assets/', import.meta.url);
const imagePath = name => fileURLToPath(new URL(name + '.png', assets));
export const sampleTime = Date.UTC(2026, 8, 14, 10, 24);

export async function prepare(page, report, id) {
  await mkdir(assets, { recursive:true });
  await page.clock.setFixedTime(sampleTime);
  await page.emulateMedia({ reducedMotion:'reduce' });
  report.threads = { [id]: {title:'为阅读器添加夜间模式'} };
  // Data is deliberately synthetic. No connection to Codex or its files.
  const stats = report.studio.threads[id];
  stats.startedAt = sampleTime - 132000;
  stats.turnTools = 4;
  stats.plan = [
    { step:'检查配色与字体', status:'completed' },
    { step:'验证深色主题的对比度', status:'in_progress' },
    { step:'整理测试结果', status:'pending' }
  ];
  stats.recentTools = [{ name:'exec_command', status:'running', at:sampleTime - 3200, turn:7 }];
  stats.recentActions = [
    { name:'view_image', status:'completed', at:sampleTime-8100, turn:7, durationMs:421 },
    { name:'file_change', status:'completed', at:sampleTime-36020, turn:7, durationMs:285 },
    { name:'exec_command', status:'completed', at:sampleTime-68440, turn:7, durationMs:2650 }
  ];
  for (const op of stats.recentActions) stats.recentTools.push({
    name:'exec', status:'completed', doneAt:op.at+10, at:op.at-op.durationMs-20, turn:op.turn
  });
  report.studio.days = Array.from({length:182}, (_,i) => {
    const n = (i * i * 49 + i * 27 + 9) % 193;
    const total = 3200 + n * n * 23;
    return {
      date:new Date(sampleTime - (181-i)*86400000).toISOString().slice(0,10),
      calls:Math.ceil(total/22000), total, models:{Codex:total}
    };
  }).filter((_,i) => i%13 !== 1 && (i%7 < 5 || i%11 < 4));
}

const backdrop = `
  background:
    radial-gradient(ellipse at 94% 7%,#dfebf7a6,transparent 52%),
    radial-gradient(ellipse at 7% 98%,#fedfcb96,transparent 50%),#f9f7f2;
`;
export async function hero(page) {
  // Only the background, sample marker and wordmark belong to the poster.
  // The progress card, characters, composer and live bar are actual fixture DOM.
  await page.mouse.move(10,10);
  const layout = await page.addStyleTag({content:`
    body{min-height:100vh;${backdrop}}
    .sample{display:none}
    main{position:absolute;inset:255px 0 15px;min-height:0}
    .poster{position:absolute;left:calc(50% - 408px);top:286px;color:#282623}
    .poster small{display:flex;align-items:center;gap:9px;font:600 12px/1.25 Menlo,monospace;letter-spacing:.14em;color:#726860}
    .poster small::before{content:"";width:11px;height:11px;background:#dd7550;box-shadow:14px 0 #edaa8f,28px 0 #f5cebc;margin-right:30px}
    .poster h1{font:500 98px/.98 Georgia,serif;letter-spacing:-4px;margin:27px 0 0 -5px}
    .poster i{display:block;margin-top:6px;font:italic 52px/1.13 Georgia,serif;letter-spacing:-1.5px;color:#c75b35}
    .poster p{font:400 14px/1.6 -apple-system,sans-serif;letter-spacing:.08em;color:#756d64;margin-top:28px}
  `});
  await page.evaluate(()=>{
    const title = document.createElement('div');
    title.className = 'poster';
    title.innerHTML = '<small>DESKTOP EDITION</small><h1>San Studio</h1><i>for Codex</i><p>组件预览　/　示例数据</p>';
    document.body.append(title);
  });
  await page.waitForTimeout(300);
  const card=page.locator('#codex-studio-progress');
  assert.equal(await card.locator('#plan > div').count(), 3);
  assert.equal(await card.locator('#tools > div').count(), 4);
  const box=await card.boundingBox(), pets=await page.locator('.pets').boundingBox();
  assert(box && pets && box.y + box.height < pets.y);
  await page.screenshot({path:imagePath('hero'),clip:{x:40,y:205,width:970,height:635},animations:'disabled'});
  await layout.evaluate(el=>el.remove());
  await page.locator('.poster').evaluate(el=>el.remove());
  await page.waitForTimeout(180);
}

export async function home(page) {
  await page.mouse.move(10,10);
  const layout = await page.addStyleTag({content:`
    body{min-height:100vh;${backdrop}}
    main{padding-bottom:42px}
    form{max-width:710px}
  `});
  await page.waitForTimeout(200);
  const top=await page.locator('[data-san-top]').boundingBox();
  const y=Math.floor(top.y)-32;
  const clip={x:120,y,width:810,height:840-y};
  await page.screenshot({path:imagePath('home'),clip,animations:'disabled'});
  await layout.evaluate(el=>el.remove());
}

export async function panel(page) {
  await page.mouse.move(10,10);
  return page.locator('#san-studio-telemetry').screenshot({animations:'disabled',omitBackground:true});
}

export async function details(page, context, tools) {
  // The two controls are mutually exclusive. Place both screenshots on a separate sheet.
  const sheet=await page.context().browser().newPage({offline:true,deviceScaleFactor:2});
  try {
    await sheet.setViewportSize({width:862,height:570});
    await sheet.setContent(`<!doctype html><style>
      body{margin:0;display:flex;gap:36px;align-items:center;justify-content:center;min-height:100vh;${backdrop}}
      img{border-radius:17px;box-shadow:0 14px 32px #44271613,0 1px 4px #1708030f}
    </style>` + [context,tools].map(png=>'<img alt="" src="data:image/png;base64,'+png.toString('base64')+'">').join(''));
    await sheet.evaluate(()=>Promise.all(Array.from(document.images, async img=>{
      await img.decode();
      img.style.width=img.naturalWidth/devicePixelRatio + 'px';
    })));
    await sheet.screenshot({path:imagePath('details')});
  } finally { await sheet.close(); }
}
