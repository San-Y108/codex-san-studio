// An optional per-user copy of the portable app. No service, login item or shell profile.
import { createHash } from 'node:crypto';
import { constants, createReadStream, createWriteStream } from 'node:fs';
import { chmod, link, lstat, mkdir, readdir, readFile, realpath, rename, rm, rmdir, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const product = 'codex-san-studio';
const folder = 'San Studio for Codex';
const marker = '.san-studio-install.json';
const metadata = new Set(['.DS_Store', 'desktop.ini', 'Thumbs.db']);
const assets = ['hero', 'home', 'details'].map(name => 'docs/assets/' + name + '.png');
const required = [
  'package.json', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'README.md', 'README.en.md',
  'docs/INSTALL_AGENT.md', 'docs/PRIVACY.md', 'desktop/agent.mjs', 'desktop/portable-install.mjs',
  'desktop/studio-mascots-LICENSE.txt', 'desktop/vendor/agy/LICENSE', 'desktop/crab-LICENSE.txt'
];

export function installRoot({ platform = process.platform, home = homedir(), env = process.env } = {}) {
  if (platform === 'darwin') return path.posix.join(home, 'Applications', folder);
  if (platform === 'win32') return path.win32.join(env.LOCALAPPDATA || path.win32.join(home, 'AppData', 'Local'), 'Programs', folder);
  throw Error('San Studio 仅支持 macOS 和 Windows。');
}

function layout(platform) {
  if (!['darwin', 'win32'].includes(platform)) throw Error('不支持的安装平台。');
  const win = platform === 'win32';
  const commands = ['Start', 'Status', 'Uninstall'].map(s => s + (win ? '.cmd' : '.command'));
  return { mandatory: [...required, ...commands], node: 'runtime/node' + (win ? '.exe' : '') };
}

async function inspect(file) {
  try {
    const stat = await lstat(file);
    if (stat.isSymbolicLink()) throw Error('拒绝符号链接或目录联接点：' + file);
    return stat;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

// Check each existing directory before descending into it. On macOS the system
// aliases /tmp and /var are used by the standard temporary directory API.
async function directory(dir, create = false) {
  if (typeof dir !== 'string' || !dir || dir.split(/[\\/]/).includes('..')) throw Error('无效目录。');
  const full = path.resolve(dir);
  let current = path.parse(full).root;
  for (const part of full.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    if (process.platform === 'darwin' && ['/tmp', '/var'].includes(current) &&
        await realpath(current) === '/private' + current) current = '/private' + current;
    let info = await inspect(current);
    if (!info && create) {
      await mkdir(current, { mode: 0o700 });
      info = await inspect(current);
    }
    if (!info) return null;
    if (!info.isDirectory()) throw Error('路径不是文件夹：' + current);
  }
  return current;
}

function contains(parent, child) {
  const rel = path.relative(parent, child);
  return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
}

const sourceCode = /^desktop\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.(?:mjs|css|html)$/;
function validateNames(names, platform) {
  const { mandatory, node } = layout(platform);
  const allowed = new Set([...mandatory, ...assets, node, 'runtime/LICENSE']);
  if (mandatory.some(file => !names.includes(file)) || names.includes(node) !== names.includes('runtime/LICENSE')) {
    throw Error('安装文件或许可证不完整，请重新解压发行包。');
  }
  const seen = new Set();
  for (const name of names) {
    if ((!allowed.has(name) && !sourceCode.test(name)) || seen.has(name.toLowerCase()) ||
        /\/(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|\/|$)/i.test(name)) throw Error('无效或重复的安装路径。');
    seen.add(name.toLowerCase());
  }
}

async function sourceList(source, platform) {
  const { mandatory, node } = layout(platform);
  const files = new Set(mandatory);
  async function collect(dir) {
    for (const name of await readdir(path.join(source, dir))) {
      const key = dir + '/' + name;
      const info = await inspect(path.join(source, key));
      if (info?.isDirectory() && /^[A-Za-z0-9_-]+$/.test(name)) await collect(key);
      else if (info?.isFile() && sourceCode.test(key)) files.add(key);
    }
  }
  if (!await directory(path.join(source, 'desktop'))) throw Error('找不到 desktop 文件夹。');
  await collect('desktop');
  if (await directory(path.join(source, 'docs/assets'))) {
    for (const file of assets) if (await inspect(path.join(source, file))) files.add(file);
  }
  if (await directory(path.join(source, 'runtime'))) {
    files.add(node);
    files.add('runtime/LICENSE');
  }
  const names = [...files].sort();
  validateNames(names, platform);
  return names;
}

async function hashFile(file, output) {
  const stat = await inspect(file);
  if (!stat?.isFile()) throw Error('缺少普通文件：' + file);
  const input = createReadStream(file, { flags: constants.O_RDONLY | (constants.O_NOFOLLOW || 0) });
  const hash = createHash('sha256');
  if (output) {
    await mkdir(path.dirname(output), { recursive: true, mode: 0o700 });
    await pipeline(input, async function* (chunks) {
      for await (const chunk of chunks) { hash.update(chunk); yield chunk; }
    }, createWriteStream(output, { flags: 'wx', mode: 0o600 }));
    await chmod(output, stat.mode & 0o777);
  } else {
    for await (const chunk of input) hash.update(chunk);
  }
  return hash.digest('hex');
}

function parentDirs(names) {
  const dirs = new Set(['.']);
  for (const file of names) {
    let dir = path.posix.dirname(file);
    while (!dirs.has(dir)) {
      dirs.add(dir);
      dir = path.posix.dirname(dir);
    }
  }
  return [...dirs].sort((a, b) => a.length - b.length);
}

// Treat the on-disk manifest as untrusted input. Validate the allowlist and
// every parent directory before following a filename from it.
async function verify(root, platform, updating = false) {
  const file = path.join(root, marker);
  const stat = await inspect(file);
  if (!stat?.isFile() || stat.size > 1024 * 1024) throw Error('无法确认目录归属，已保留原文件：' + root);
  const manifest = JSON.parse(await readFile(file, 'utf8'));
  if (manifest?.product !== product || manifest.format !== 1 || (platform && manifest.platform !== platform) ||
      !manifest.files || Array.isArray(manifest.files) || typeof manifest.files !== 'object') throw Error('安装清单无效。');
  const names = Object.keys(manifest.files);
  validateNames(names, manifest.platform);
  const dirs = parentDirs(names);
  const allowed = new Set([...names, ...dirs, marker]);
  const preserve = [];
  for (const dir of dirs) {
    const full = path.join(root, dir);
    if (!(await inspect(full))?.isDirectory()) throw Error('安装目录不完整：' + full);
    if (updating) {
      for (const entry of await readdir(full)) {
        const key = path.posix.join(dir, entry);
        if (allowed.has(key)) continue;
        if (!metadata.has(entry) || !(await inspect(path.join(root, key)))?.isFile()) {
          throw Error('请先移出自行添加的内容再更新：' + key);
        }
        preserve.push(key);
      }
    }
  }
  for (const key of names) {
    if (manifest.files[key] !== await hashFile(path.join(root, key))) throw Error('安装文件已更改，已停止操作：' + key);
  }
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  if (pkg?.name !== product) throw Error('无法识别 San Studio 安装包。');
  return { names, dirs, preserve };
}

export async function isInstalled(root = installRoot()) {
  try {
    const target = await directory(root);
    if (!target) return false;
    await verify(target);
    return true;
  } catch { return false; }
}

// Never recursively delete a user-controlled installation. Only unlink the
// verified files; any unrelated additions keep their parent folders alive.
async function removeOwned(root, { names, dirs }) {
  for (const file of [...names, marker]) await unlink(path.join(root, file));
  for (const dir of dirs.reverse()) {
    try { await rmdir(path.join(root, dir)); }
    catch (error) { if (!['ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error; }
  }
}

async function locked(root, run) {
  const lock = root + '.install-lock';
  await mkdir(lock, { mode: 0o700 });
  try { return await run(lock); }
  finally {
    // A failed rollback may still have a previous copy here. Never discard it.
    await rmdir(lock).catch(() => {});
  }
}

export async function installFiles(source, root = installRoot(), platform = process.platform) {
  const base = await directory(source);
  if (!base) throw Error('未找到安装包。');
  const files = await sourceList(base, platform);
  const resolved = path.resolve(root);
  if (!root || resolved === path.parse(resolved).root || root.split(/[\\/]/).includes('..') ||
      contains(base, resolved) || contains(resolved, base)) throw Error('安装目录与源目录必须独立。');
  const parent = await directory(path.dirname(resolved), true);
  const dest = path.join(parent, path.basename(resolved));
  if (contains(base, dest) || contains(dest, base)) throw Error('安装目录与源目录必须独立。');
  return locked(dest, async lock => {
    const stage = path.join(lock, 'new');
    const previous = path.join(lock, 'previous');
    await mkdir(stage, { mode: 0o700 });
    try {
      const record = { product, format: 1, platform, files: {} };
      for (const name of files) record.files[name] = await hashFile(path.join(base, name), path.join(stage, name));
      await writeFile(path.join(stage, marker), JSON.stringify(record, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      await verify(stage, platform, true);
      const existing = await directory(dest);
      const owned = existing && await verify(existing, platform, true);
      if (owned) {
        // Keep Finder/Explorer metadata in place across the directory swap.
        // Hard links never overwrite a file and leave the original intact on failure.
        for (const name of owned.preserve) {
          await mkdir(path.dirname(path.join(stage, name)), { recursive: true, mode: 0o700 });
          await link(path.join(dest, name), path.join(stage, name));
        }
        await rename(dest, previous);
      }
      try { await rename(stage, dest); }
      catch (error) {
        if (owned) await rename(previous, dest);
        throw error;
      }
      if (owned) {
        for (const name of owned.preserve) {
          const old = await inspect(path.join(previous, name));
          const kept = await inspect(path.join(dest, name));
          if (old && kept && old.dev === kept.dev && old.ino === kept.ino) await unlink(path.join(previous, name));
        }
        await removeOwned(previous, owned);
      }
      return dest;
    } finally {
      // Only a newly-created staging directory is ever removed recursively.
      await rm(stage, { recursive: true, force: true });
    }
  });
}

export async function uninstallFiles(root = installRoot()) {
  const dest = await directory(root);
  if (!dest) return false;
  if (dest === path.parse(dest).root) throw Error('无效目录。');
  if (process.platform === 'win32' && [fileURLToPath(import.meta.url), process.execPath, process.argv[1]]
    .some(file => file && contains(dest, path.resolve(file)))) {
    throw Error('请从原始解压包运行 Uninstall.cmd，Windows 无法卸载正在使用的副本。');
  }
  return locked(dest, async () => {
    const owned = await verify(dest);
    await removeOwned(dest, owned);
    return true;
  });
}
