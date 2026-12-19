import test from 'node:test';
import assert from 'node:assert/strict';
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { installFiles, installRoot, isInstalled, uninstallFiles } from '../desktop/portable-install.mjs';

const { join, dirname } = path;
const read = file => readFile(file, 'utf8');
const absent = file => assert.rejects(lstat(file), { code: 'ENOENT' });
const marker = '.san-studio-install.json';
async function put(file, text = 'fixture', mode = 0o600) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text, { mode });
}

async function sample(t) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-install-')));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'release source');
  const target = join(dir, '个人目录', 'San Studio for Codex');
  await put(join(source, 'package.json'), JSON.stringify({ name: 'codex-san-studio', version: '1.0.0' }));
  for (const file of [
    'desktop/agent.mjs', 'desktop/portable-install.mjs', 'desktop/vendor/agy/LICENSE',
    'desktop/vendor/agy/sidebar-beam.css', 'desktop/overview.html', 'desktop/studio-mascots-LICENSE.txt',
    'desktop/crab-LICENSE.txt', 'docs/INSTALL_AGENT.md', 'docs/PRIVACY.md',
    'LICENSE', 'THIRD_PARTY_NOTICES.md', 'README.md', 'README.en.md'
  ]) await put(join(source, file));
  for (const stem of ['Install', 'Start', 'Status', 'Uninstall']) {
    for (const ext of ['command', 'cmd']) await put(join(source, stem + '.' + ext), stem, 0o755);
  }
  return { dir, source, target };
}

test('default locations follow macOS user home and Windows LocalAppData', () => {
  assert.equal(installRoot({ platform: 'darwin', home: '/test' }), '/test/Applications/San Studio for Codex');
  assert.equal(installRoot({ platform: 'win32', home: 'C:/Test', env: {} }),
    path.win32.join('C:/Test/AppData/Local/Programs', 'San Studio for Codex'));
  assert.equal(installRoot({ platform: 'win32', home: 'C:/Test', env: { LOCALAPPDATA: 'D:/My Apps' } }),
    path.win32.join('D:/My Apps/Programs', 'San Studio for Codex'));
  assert.throws(() => installRoot({ platform: 'linux' }));
});

test('copy only distribution files and preserve scripts, hashes, and extra files on uninstall', async t => {
  const { source, target } = await sample(t);
  for (const file of ['.env', 'desktop/data.log', 'desktop/.private.mjs', 'test/case.mjs',
    'docs/assets/excluded.png', 'docs/assets/hero.png', 'docs/assets/home.png', 'docs/assets/details.png']) {
    await put(join(source, file));
  }
  assert.equal(await isInstalled(target), false);
  assert.equal(await installFiles(source, target, 'darwin'), target);
  assert.equal(await isInstalled(target), true);
  for (const file of ['.env', 'desktop/data.log', 'desktop/.private.mjs', 'test/case.mjs',
    'docs/assets/excluded.png', 'Start.cmd', 'Install.command', 'runtime']) await absent(join(target, file));
  for (const item of ['desktop/vendor/agy/sidebar-beam.css', 'desktop/overview.html', 'docs/assets/hero.png',
    'docs/assets/home.png', 'docs/assets/details.png']) assert.equal(await read(join(target, item)), 'fixture');
  if (process.platform !== 'win32') assert.ok((await lstat(join(target, 'Start.command'))).mode & 0o100);
  const { files } = JSON.parse(await read(join(target, marker)));
  for (const [name, expected] of Object.entries(files)) {
    const bytes = await readFile(join(target, name));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected);
  }
  const extra = join(target, 'desktop', 'extra.notes');
  await put(extra, 'keep');
  await assert.rejects(installFiles(source, target, 'darwin'), /移出/);
  assert.equal(await uninstallFiles(target), true);
  assert.equal(await read(extra), 'keep');
  assert.equal(await isInstalled(target), false);
  await absent(join(target, marker));
  assert.equal(await read(join(source, 'Start.command')), 'Start');
});

test('Windows bundle includes runtime and licenses, update switches files and clean uninstall is idempotent', async t => {
  const { source, target } = await sample(t);
  await put(join(source, 'runtime/node.exe'), 'executable');
  await put(join(source, 'runtime/LICENSE'));
  await put(join(source, 'runtime/debug.log'));
  await installFiles(source, target, 'win32');
  await absent(join(target, 'runtime/debug.log'));
  await absent(join(target, 'Status.command'));
  assert.equal(await read(join(target, 'runtime/node.exe')), 'executable');
  assert.equal(await read(join(target, 'Status.cmd')), 'Status');
  await put(join(source, 'desktop/agent.mjs'), 'second');
  await rm(join(source, 'desktop/overview.html'));
  await installFiles(source, target, 'win32');
  assert.equal(await read(join(target, 'desktop/agent.mjs')), 'second');
  await absent(join(target, 'desktop/overview.html'));
  await rm(join(source, 'runtime/LICENSE'));
  await assert.rejects(installFiles(source, target, 'win32'));
  assert.equal(await isInstalled(target), true);
  assert.equal(await uninstallFiles(target), true);
  await absent(target);
  assert.equal(await uninstallFiles(target), false);
});

test('reject overlapping source, installation locks and unowned folders', async t => {
  const { source, target, dir } = await sample(t);
  await assert.rejects(installFiles(source, source, 'darwin'));
  await assert.rejects(installFiles(source, dir, 'darwin'));
  await assert.rejects(installFiles(source, join(source, 'nested', 'dest'), 'darwin'));
  await absent(join(source, 'nested'));
  await put(target + '.install-lock/not-ours');
  await assert.rejects(installFiles(source, target, 'darwin'), { code: 'EEXIST' });
  await absent(target);
  await rm(target + '.install-lock', { recursive: true });
  await put(join(target, 'notes'));
  await assert.rejects(installFiles(source, target, 'darwin'), /归属/);
  await assert.rejects(uninstallFiles(target), /归属/);
  assert.equal(await read(join(target, 'notes')), 'fixture');
});

test('modified files or a path traversal in a manifest prevent any removal', async t => {
  const { source, target, dir } = await sample(t);
  await installFiles(source, target, 'darwin');
  const app = join(target, 'desktop/agent.mjs');
  await put(app, 'changed locally');
  assert.equal(await isInstalled(target), false);
  await assert.rejects(uninstallFiles(target), /更改/);
  await assert.rejects(installFiles(source, target, 'darwin'), /更改/);
  assert.equal(await read(app), 'changed locally');
  await put(app);
  const manifest = JSON.parse(await read(join(target, marker)));
  await put(join(dir, 'private'));
  manifest.files['desktop/../../../private'] = manifest.files['desktop/agent.mjs'];
  await put(join(target, marker), JSON.stringify(manifest));
  await assert.rejects(uninstallFiles(target), /路径/);
  assert.equal(await read(join(dir, 'private')), 'fixture');
  assert.equal(await read(app), 'fixture');
});

test('refuse linked source, destination and managed parent folders without touching the original', async t => {
  const { source, target, dir } = await sample(t);
  const linked = join(dir, 'linked');
  const linkDir = (src, dst) => symlink(src, dst, process.platform === 'win32' ? 'junction' : 'dir');
  await linkDir(source, linked);
  await assert.rejects(installFiles(linked, target, 'darwin'), /链接/);
  await assert.rejects(installFiles(source, join(linked, 'dest'), 'darwin'), /链接/);
  await linkDir(dir, join(source, 'desktop/other'));
  await assert.rejects(installFiles(source, target, 'darwin'), /链接/);
  await rm(join(source, 'desktop/other'));
  await installFiles(source, target, 'darwin');
  const original = join(dir, 'original');
  await rename(join(target, 'desktop'), original);
  await linkDir(original, join(target, 'desktop'));
  assert.equal(await isInstalled(target), false);
  await assert.rejects(uninstallFiles(target), /链接/);
  await assert.rejects(installFiles(source, target, 'darwin'), /链接/);
  assert.equal(await read(join(original, 'agent.mjs')), 'fixture');
});

test('Finder and Explorer metadata survive an upgrade and are left untouched on uninstall', async t => {
  const { source, target } = await sample(t);
  await installFiles(source, target, 'darwin');
  const files = ['.DS_Store', 'desktop/desktop.ini', 'docs/Thumbs.db'];
  for (const file of files) await put(join(target, file), 'user metadata');
  await put(join(source, 'desktop/agent.mjs'), 'upgraded');
  await installFiles(source, target, 'darwin');
  assert.equal(await read(join(target, 'desktop/agent.mjs')), 'upgraded');
  assert.equal(await isInstalled(target), true);
  for (const file of files) assert.equal(await read(join(target, file)), 'user metadata');
  await absent(target + '.install-lock');
  await uninstallFiles(target);
  await absent(join(target, 'desktop/agent.mjs'));
  for (const file of files) assert.equal(await read(join(target, file)), 'user metadata');
});
