import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {access, mkdir, readFile, rename, unlink, writeFile, lstat} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs, promisify} from 'node:util';
import {runStudio} from './daemon.mjs';
import {discoverWindowsCodexTarget} from './win32.mjs';
import {installFiles, installRoot, isInstalled, uninstallFiles} from './portable-install.mjs';

const source = fileURLToPath(new URL('../', import.meta.url));
const version = JSON.parse(await readFile(join(source,'package.json'),'utf8')).version;
const exists = p => access(p).then(()=>true,()=>false);

export function checkRuntime(nodeVersion = process.versions.node) {
  const [major,minor] = nodeVersion.split('.').map(Number);
  if (major < 22 || major === 22 && minor < 15 || major === 23 && minor < 8) {
    throw Error('需要 Node.js 22.15+，推荐使用附带 Node 24 的便携包。');
  }
}

export async function findApp(spec, {platform=process.platform,home=homedir(),check=exists}={}) {
  if (platform === 'win32') {
    const target = await discoverWindowsCodexTarget(spec);
    if (target) return target;
  } else if (platform === 'darwin') {
    const choices = spec ? [resolve(spec)] : ['Codex.app','ChatGPT.app'].flatMap(name =>
      [join('/Applications',name),join(home,'Applications',name)]);
    for (const app of choices) if (app.endsWith('.app') && await check(join(app,'Contents/MacOS'))) return app;
  }
  throw Error('未找到桌面端。可使用 npm start -- --app "应用路径" 指定安装位置。');
}

export async function stockInstalled(platform=process.platform,home=homedir()) {
  if (platform === 'darwin') return exists(join(home,'Library/LaunchAgents/com.codex-powertools.agent.plist'));
  if (platform === 'win32') {
    const reg = join(process.env.SystemRoot || 'C:\\Windows','System32','reg.exe');
    return promisify(execFile)(reg,['query','HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run','/v','CodexPowertoolsAgent'],
      {windowsHide:true}).then(()=>true,()=>false);
  }
  return false;
}

function sessionPath() {
  const parent = process.platform === 'darwin' ? join(homedir(),'Library/Caches') :
    process.env.LOCALAPPDATA || join(homedir(),'AppData/Local');
  return join(parent,'codex-san-studio');
}
const alive = pid => {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid,0); return true; } catch (e) { return e.code === 'EPERM'; }
};
export async function readSession(dir=sessionPath()) {
  try {
    const id = Number(await readFile(join(dir,'active.pid'),'utf8'));
    if (!alive(id)) return null;
    const data = await readFile(join(dir,'status.json'),'utf8').then(JSON.parse,()=>null);
    return {pid:id, status:data?.pid === id ? data.status : '正在启动'};
  } catch { return null; }
}

// Store only the foreground launcher's PID and non-identifying status labels.
export async function beginSession(dir=sessionPath()) {
  await mkdir(dir,{recursive:true,mode:0o700});
  const info = await lstat(dir);
  if (!info.isDirectory() || (process.getuid && info.uid !== process.getuid())) throw Error('无法使用当前缓存目录。');
  const lock = join(dir,'active.pid'), file = join(dir,'status.json');
  const claim = () => writeFile(lock,String(process.pid),{flag:'wx',mode:0o600});
  try { await claim(); } catch(e) {
    if (e.code !== 'EEXIST') throw e;
    const saved = Number(await readFile(lock,'utf8'));
    if (!Number.isSafeInteger(saved) || saved <= 0 || alive(saved)) throw Error('已有 San Studio 窗口，请勿重复启动。');
    await unlink(lock);
    await claim();
  }
  let pending = Promise.resolve();
  return {
    record(status) {
      pending = pending.then(async()=>{
        const temp = join(dir,randomUUID()+'.tmp');
        await writeFile(temp,JSON.stringify({pid:process.pid,status}),{flag:'wx',mode:0o600});
        await rename(temp,file);
      }).catch(()=>{});
    },
    async close() {
      await pending;
      if ((await readSession(dir))?.pid !== process.pid) return;
      await unlink(file).catch(()=>{});
      await unlink(lock);
    }
  };
}

export async function main(args=process.argv.slice(2)) {
  const {positionals,values} = parseArgs({args,allowPositionals:true,options:{app:{type:'string'},home:{type:'string'}}});
  const [action='status'] = positionals;
  checkRuntime();
  console.log('San Studio for Codex v'+version+' · '+process.platform+' '+process.arch+' · Node '+process.versions.node);
  if (!['darwin','win32'].includes(process.platform)) throw Error('便携启动目前支持 macOS 和 Windows。');
  const session = await readSession();
  if (action === 'status') {
    console.log('独立安装副本 · '+(await isInstalled() ? '已安装' : '无完整副本'));
    console.log('运行状态 · '+(session?.status || '未启动'));
    if (await stockInstalled()) console.log('已检测到 Powertools 后台配置，San Studio 不会同时加载。');
    return;
  }
  if (session) throw Error('San Studio 正在运行，请先在其启动窗口按 Ctrl+C。');
  if (action === 'uninstall') {
    console.log(await uninstallFiles() ? '已移除独立安装副本。' : '没有独立安装副本。便携版可直接删除解压目录。');
    return;
  }
  if (action === 'install') {
    await installFiles(source);
    console.log('已安装至 '+installRoot()+'，双击其中的 Start 启动。不会注册开机自启。');
    return;
  }
  if (action !== 'start') throw Error('可用操作为 start、install、status、uninstall。');
  if (await stockInstalled()) throw Error('检测到已有 Codex Powertools 后台配置。为防止重复挂载，本次已停止，原版未改动。');
  const app = await findApp(values.app);
  const home = resolve(values.home || process.env.CODEX_HOME || join(homedir(),'.codex'));
  if (!await exists(home)) throw Error('找不到 Codex 数据目录。请先在客户端使用一次本地会话，或指定 --home。');
  const state = await beginSession();
  const controller = new AbortController();
  const stop = () => controller.abort();
  const events = ['SIGINT','SIGTERM','SIGHUP','SIGBREAK'].filter(s => process.platform === 'win32' || s !== 'SIGBREAK');
  for (const evt of events) process.on(evt,stop);
  console.log('请保留此窗口。按 Ctrl+C 可停止增强界面，不会关闭 Codex。');
  try {
    await runStudio({app,home,signal:controller.signal,log:message => {console.log(message);state.record(message);}});
  } finally {
    for (const evt of events) process.off(evt,stop);
    await state.close();
  }
}

const sameEntry = (a,b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
if (process.argv[1] && sameEntry(resolve(process.argv[1]),fileURLToPath(import.meta.url))) {
  main().then(()=>process.exit(0),err=>{console.error(err.message);process.exitCode=1;});
}
