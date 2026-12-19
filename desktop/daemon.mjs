// Portable, foreground session. No launch agent, registry entry or forced restart.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { createSidebarMounter } from './mount-sidebar.mjs';
import { runOnCodexPages } from './cdp.mjs';
import { installSidebar } from './renderer.mjs';
import { createWindowsProcessQueryClient, discoverWindowsCodexTarget,
  launchWindowsCodexWithCdp, listWindowsCodexProcesses } from './win32.mjs';

const execFileAsync = promisify(execFile);

export const DEFAULT_APP_PATH = '/Applications/ChatGPT.app';
export const DEFAULT_CDP_PORT = '0';

export function parseEtimeSeconds(etime) {
  const value = String(etime ?? '').trim();
  const match = value.match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/);
  if (!match) return Number.POSITIVE_INFINITY;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3]);
  const seconds = Number(match[4]);
  return (((days * 24) + hours) * 60 + minutes) * 60 + seconds;
}

export function findCodexProcesses(psOutput, appPath = DEFAULT_APP_PATH) {
  const macosPrefix = path.join(appPath, 'Contents/MacOS') + path.sep;
  const processes = [];
  for (const line of String(psOutput ?? '').split(/\r?\n/)) {
    const match = line.match(/^\s*(\d+)\s+(\S+)\s+(.+)$/);
    if (!match) continue;
    const pid = Number(match[1]);
    const etime = match[2];
    const command = match[3].trim();
    if (!command.startsWith(macosPrefix) || /(?:^|\s)--type(?:=|\s)/.test(command)) continue;
    if (/(?:^|\s)--user-data-dir(?:=|\s|$)/.test(command)) continue;
    const portMatch = command.match(/(?:^|\s)--remote-debugging-port(?:=|\s)(\d+)(?:\s|$)/);
    processes.push({
      pid,
      etime,
      elapsedSeconds: parseEtimeSeconds(etime),
      command,
      hasCdp: Boolean(portMatch),
      cdpPort: portMatch ? portMatch[1] : undefined
    });
  }
  return processes;
}

export async function listCodexProcesses(appPath = process.platform === 'darwin' ? DEFAULT_APP_PATH : undefined, options = {}) {
  if (process.platform === 'win32') {
    const target = (appPath && typeof appPath === 'object' && appPath.kind)
      ? appPath
      : (appPath ? await discoverWindowsCodexTarget(appPath) : null);
    return listWindowsCodexProcesses(target, options);
  }
  const { stdout } = await execFileAsync('/bin/ps', ['-axo', 'pid=,etime=,command='], { maxBuffer: 4 * 1024 * 1024 });
  return findCodexProcesses(stdout, appPath ?? DEFAULT_APP_PATH);
}

export async function launchCodexWithCdp(appPath = process.platform === 'darwin' ? DEFAULT_APP_PATH : undefined, port = DEFAULT_CDP_PORT) {
  if (process.platform === 'win32') {
    await launchWindowsCodexWithCdp(appPath, port);
    return;
  }
  await execFileAsync('/usr/bin/open', [
    '-a', appPath ?? DEFAULT_APP_PATH,
    '--args',
    '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=' + String(port)
  ]);
}

export function summary(results) {
  const live = results.find(r => r.link?.linked) ?? results.find(r => r.visible);
  if (!live) return '正在等待 Codex 侧栏';
  const label = {ready:'已挂载',off:'已关闭',waiting:'等待输入框',degraded:'暂时不可用'}[live.studio];
  const parts = ['San Studio ' + (label || '已连接')];
  const link = live.link;
  if (link?.linked) {
    parts.push('已连接本地会话');
    for (const [key,name] of Object.entries({turns:'轮次',context:'上下文',tools:'工具',hasQuota:'额度'})) {
      parts.push(name + (link[key] ? '✓' : '—'));
    }
    if (link.working) parts.push(link.progress === 'expanded' ? '工作中 · 浮窗展开' : '工作中');
  } else parts.push(link?.home ? '新对话' : '等待会话数据');
  if (live.studioPending) parts.push('历史汇总中');
  return parts.join(' · ');
}

export function targetProcess(processes) {
  if (!processes.length) return null;
  const target = processes.find(p => p.hasCdp);
  if (!target) throw Error('客户端正在运行，尚未启用本机调试。请保存工作并自行完全退出，再用 Start 打开。');
  if (processes.filter(p => p.hasCdp).length !== 1) throw Error('发现多个客户端实例，请只保留一个再试。');
  const address = target.command?.match(/--remote-debugging-address(?:=|\s+)([^" ]+)/)?.[1];
  if (address && !['127.0.0.1','localhost','::1'].includes(address)) throw Error('只支持本机回环调试地址。');
  return target;
}

// Dependency injection keeps lifecycle tests independent of any real desktop.
export async function runStudio({app,home,signal,log=console.log}, {
  list = listCodexProcesses, launch = launchCodexWithCdp,
  mount = createSidebarMounter, remove = port => runOnCodexPages(port, installSidebar, null),
  pause = ms => delay(ms, undefined, {signal}).catch(e => { if (!signal?.aborted) throw e; }),
  query = process.platform === 'win32' && list === listCodexProcesses ? createWindowsProcessQueryClient() : null
} = {}) {
  let port, connected = false, last = '', attachedPid;
  const status = text => { if (text !== last) log(text); last = text; };
  const processes = () => list(app, {queryClient:query});
  try {
    let proc = targetProcess(await processes());
    if (!proc && !signal?.aborted) {
      status('正在启动桌面端 · 随机本机回环端口');
      await launch(app,'0');
      for (let attempts=0; attempts<60 && !proc && !signal?.aborted; attempts++) {
        await pause(500);
        proc = targetProcess(await processes());
      }
      if (signal?.aborted) return;
      if (!proc) throw Error('桌面端未在 30 秒内启动，请检查应用路径和系统权限。');
    }
    if (signal?.aborted) return;
    attachedPid = proc.pid;
    port = proc.cdpPort === '0' ? undefined : proc.cdpPort;
    const once = await mount({home,app,watch:true,cache:true});
    let failures = 0, misses = 0;
    while (!signal?.aborted) {
      const current = (await processes()).find(p => p.pid === attachedPid && p.hasCdp);
      if (!current) {
        if (++misses >= 2) { connected = false; break; }
        await pause(700);
        continue;
      }
      misses = 0;
      let results;
      try {
        results = await once(port);
        failures = 0;
      } catch {
        if (++failures >= 35) throw Error('无法连接本机 Codex 窗口，请核对客户端版本和桌面调试支持。');
        status('正在等待桌面窗口就绪…');
        await pause(1100);
        continue;
      }
      connected = results.some(r => r.mounted);
      if (results.some(r => r.conflict)) throw Error('检测到 Powertools 正在该窗口运行，已停止本次加载。');
      status(summary(results));
      await pause(results.some(r => r.link?.working || r.link?.manual || !r.link?.linked) ? 1200 : 2600);
    }
  } finally {
    query?.close();
    if (connected) {
      try { await remove(port); }
      catch { log('未能从窗口移除界面，完全退出桌面端后将恢复。'); }
    }
  }
}
