import {createStudioFeed} from './studio-feed.mjs';
import {resolveStudioThread} from './studio-identity.mjs';
import { installStudio } from './studio.mjs';
import { mountStudioInfo } from './studio-info.mjs';
import { mountStudioMascots } from './studio-mascots.mjs';
import { mountStudioProgress } from './studio-progress.mjs';
import { mountStudioHome } from './studio-home.mjs';
import { installQuotaRing } from './quota-ring.mjs';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultHome } from './history.mjs';
import { buildReport } from './report.mjs';
import { readBuildInfo } from './release-format.mjs';
import { runOnCodexPages } from './cdp.mjs';
import { installSidebar, installUpdateControls, installUpdateToast, mountEntry } from './renderer.mjs';
import { installRecords } from './requests-quota.mjs';
import { customPeriod } from './custom-period.mjs';
import { installAppearance } from './appearance.mjs';
import { MESSAGES, installI18n, readCodexLocale, readCodexLanguageSetting } from './i18n.mjs';
import { installLiveQuota } from './live-quota.mjs';
import { mountComposerBeam } from './composer-beam.mjs';
import { mountComposerBuddy } from './composer-buddy.mjs';
import { mountComposerParticles } from './composer-particles.mjs';
import { createBeamProgram } from './vendor/agy/composer-gl.mjs';

async function localHomes(current) {
  // A Studio session only sees the data directory selected for that launch.
  return [current];
}

export function probeSidebar(expected) {
  const existing = window[Symbol.for('codex-san-studio.sidebar')];
  if (!existing || existing.instance !== expected.instance) {
    return { mounted: false, visible: false, upToDate: false };
  }
  const upToDate = existing.generatedAt === expected.generatedAt
    && existing.currentGeneratedAt === expected.currentGeneratedAt;
  existing.syncLocale?.(expected.codexLocale);
  if(expected.feed)existing.studioSetFeed?.(expected.feed);
  const action = existing.syncUpdates?.(expected.updates);
  return { mounted: true, visible: existing.visible(), studio:existing.studioStatus?.(), link:existing.studioLink?.(), studioPending:existing.studioPending?.(), upToDate, action };
}

export async function createSidebarMounter(values = {}) {
  const [template, beamCss, powerSliderCss, studioCss, panelCss, buildInfo] = await Promise.all([
    readFile(new URL('./overview.html', import.meta.url), 'utf8'),
    readFile(new URL('./vendor/agy/sidebar-beam.css', import.meta.url), 'utf8'),
    readFile(new URL('./power-slider.css', import.meta.url), 'utf8'),
    readFile(new URL('./studio.css', import.meta.url), 'utf8'),
    readFile(new URL('./studio-panels.css', import.meta.url), 'utf8'),
    values.build ? Promise.resolve(values.build) : readBuildInfo(fileURLToPath(new URL('../', import.meta.url)))
  ]);
  const instance = randomUUID();
  const helpers = [installRecords, installAppearance, mountComposerBeam, createBeamProgram, customPeriod, installI18n, installLiveQuota, mountComposerParticles, mountComposerBuddy, installUpdateControls, installUpdateToast, installQuotaRing, installStudio, mountStudioInfo, mountStudioMascots, mountStudioProgress, mountStudioHome, resolveStudioThread, mountEntry];
  const runPages = values.runOnPages ?? runOnCodexPages;
  const build = values.buildReport ?? buildReport;
  const resolveHomes = values.localHomes ?? localHomes;
  async function detectLocale() {
    const readHint = values.readCodexLocale ?? readCodexLocale;
    const setting = values.readCodexLocale
      ? { locale: await readHint(currentHome) }
      : await readCodexLanguageSetting(currentHome);
    if (setting.explicit) return setting;
    // The main profile can only provide a hint for a separate preview window.
    return setting.locale ?? (path.resolve(currentHome) !== path.resolve(home) ? await readHint(home) : null);
  }
  const nowFn = values.now ?? (() => new Date());
  const cache = values.cache === false ? undefined : new Map();
  const currentCache = values.cache === false ? undefined : new Map();
  const home = values.home ?? defaultHome();
  const currentHome = values['preview-home'] ?? home;
  const feed=values.feed??(values.watch&&!values.offline?await createStudioFeed(currentHome).catch(()=>null):null);
  let requested=[], lastFeed='';
  let report, currentReport;
  let loadingReport, completedAt, retryAfter=0;
  function refreshInBackground() {
    if (refreshPromise || nowFn().getTime()<retryAfter) return;
    ensureReports().catch(error=>{
      retryAfter=nowFn().getTime()+15000;
      console.warn('Studio 本地用量统计暂不可用，将自动重试',error?.name);
    });
  }
  let refreshPromise;
  let lastMountedKey = '';
  async function ensureReports() {
    if (report && nowFn().getTime() - completedAt < 30000) return;
    if (!refreshPromise) {
      refreshPromise = (async () => {
        const homes = await resolveHomes(currentHome, home);
        const uniqueHomes = [...new Set(homes.map(dir => path.resolve(dir)))];
        const resolvedCurrent = path.resolve(currentHome);
        const now = nowFn();
        if (uniqueHomes.length === 1 && uniqueHomes[0] === resolvedCurrent) {
          report = await build({ homes: uniqueHomes, cache, now });
          currentReport = report;
          currentCache?.clear();
        } else {
          [report, currentReport] = await Promise.all([
            build({ homes: uniqueHomes, cache, now }),
            build({ home:currentHome, cache:currentCache, now })
          ]);
        }
        // Historical rollouts may come from a different login on a shared machine.
        // The live renderer is solely responsible for account quota and reset times.
        if (!values.offline) for (const item of new Set([report,currentReport])) {
          if (item.quota) item.quota = null;
          if (item.limits?.length) item.limits = [];
        }
        completedAt=nowFn().getTime();
      })().finally(() => { refreshPromise = undefined; });
    }
    await refreshPromise;
  }
  // A cold archive scan can exceed the launcher's one-minute validation window.
  // Mount the complete shell immediately and let the normal refresh replace its
  // explicit loading state. No placeholder totals are shown as account data.
  async function mountOnce(port = values.port) {
    if(values.watch){
      refreshInBackground();
      if(!report && !loadingReport){
        loadingReport=await buildReport({homes:[],now:new Date(nowFn().getTime()-86400000)});
        loadingReport.pending=true;
        loadingReport.studio.pending=true;
      }
    } else await ensureReports();
    const live=feed?await feed.sample(requested).catch(()=>null):null;
    let results=await push(port,report??loadingReport,currentReport??loadingReport,live);
    const next=[...new Set(results.flatMap(r=>[r.link?.id,r.link?.manual]).filter(Boolean))];
    if(feed && next.some(id=>!requested.includes(id))){
      const immediate=await feed.sample(next).catch(()=>null);
      if(immediate)results=await push(port,report??loadingReport,currentReport??loadingReport,immediate);
    }
    requested=next;
    return results;
  }
  async function push(port,report,currentReport,live) {
    const feedKey=live?JSON.stringify(live):'';
    const codexLocale = await detectLocale();
    const key = `${report.generatedAt}|${currentReport.generatedAt}`;
    if (lastMountedKey === key) {
      const probe = await runPages(port, probeSidebar, {
        instance,
        ...(feedKey!==lastFeed ? {feed:live} : {}),
        generatedAt: report.generatedAt,
        currentGeneratedAt: currentReport.generatedAt,
        updates: values.updates?.snapshot(),
        codexLocale
      });
      for (const result of probe) {
        if (result.action) void values.updates?.action(result.action.command, result.action.target);
      }
      if (probe.length && probe.every(r => r.upToDate)) { lastFeed=feedKey; return probe; }
    }
    const payload = {
      instance,
      template,
      feed:live,
      beamCss,
      powerSliderCss, studioCss, panelCss,
      messages: MESSAGES,
      codexLocale,
      report,
      ...(currentReport !== report ? { currentReport } : {}),
      updates: values.updates?.snapshot(),
      build: buildInfo,
      offline: values.offline
    };
    const results = await runPages(port, installSidebar, payload, helpers);
    for (const result of results) {
      if (result.action) void values.updates?.action(result.action.command, result.action.target);
    }
    lastFeed=feedKey;
    lastMountedKey = key;
    return results;
  }
  mountOnce.warmup = () => values.watch ? refreshInBackground() : ensureReports().catch(() => {});
  return mountOnce;
}
