import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readActivePort, readActivePorts, resolveCodexEndpoint } from '../desktop/cdp.mjs';
import { findCodexProcesses, parseEtimeSeconds } from '../desktop/daemon.mjs';

test('parseEtimeSeconds handles mm:ss, hh:mm:ss and dd-hh:mm:ss formats', () => {
  assert.equal(parseEtimeSeconds('00:05'), 5);
  assert.equal(parseEtimeSeconds('01:30'), 90);
  assert.equal(parseEtimeSeconds('02:03:04'), 7384);
  assert.equal(parseEtimeSeconds('1-02:03:04'), 93784);
  assert.equal(parseEtimeSeconds('invalid'), Number.POSITIVE_INFINITY);
});

test('findCodexProcesses matches main app only and ignores helpers and preview profiles', () => {
  const psOutput = [
    '  101 00:03 /Applications/ChatGPT.app/Contents/MacOS/ChatGPT',
    '  102 00:03 /Applications/ChatGPT.app/Contents/Frameworks/ChatGPT Helper (Renderer).app/Contents/MacOS/ChatGPT Helper (Renderer)',
    '  103 00:02 /Applications/ChatGPT.app/Contents/MacOS/ChatGPT --user-data-dir=/tmp/preview --remote-debugging-port=9222',
    '  104 00:10 /Applications/ChatGPT.app/Contents/MacOS/ChatGPT --remote-debugging-address=127.0.0.1 --remote-debugging-port=0',
    '  105 00:12 /Applications/ChatGPT.app/Contents/MacOS/ChatGPT --remote-debugging-port=9222'
  ].join('\n');

  const procs = findCodexProcesses(psOutput);
  assert.deepEqual(
    procs.map(p => ({ pid: p.pid, hasCdp: p.hasCdp, cdpPort: p.cdpPort, elapsed: p.elapsedSeconds })),
    [
      { pid: 101, hasCdp: false, cdpPort: undefined, elapsed: 3 },
      { pid: 104, hasCdp: true, cdpPort: '0', elapsed: 10 },
      { pid: 105, hasCdp: true, cdpPort: '9222', elapsed: 12 }
    ]
  );
});

test('readActivePort prefers Codex DevToolsActivePort and falls back to ChatGPT', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'codex-cdp-port-'));
  t.after(() => rm(home, { recursive: true, force: true }));

  assert.equal(await readActivePort(home), undefined);

  const chatgptDir = path.join(home, 'Library/Application Support/ChatGPT');
  await mkdir(chatgptDir, { recursive: true });
  await writeFile(path.join(chatgptDir, 'DevToolsActivePort'), '54321\n/devtools/browser/abc\n');
  assert.equal(await readActivePort(home), '54321');

  const codexDir = path.join(home, 'Library/Application Support/Codex');
  await mkdir(codexDir, { recursive: true });
  await writeFile(path.join(codexDir, 'DevToolsActivePort'), '61234\n/devtools/browser/def\n');
  assert.equal(await readActivePort(home), '61234');
  assert.deepEqual(await readActivePorts(home), ['61234', '54321']);

  // Newer ChatGPT port file takes precedence over an older stale Codex port file.
  const older = new Date('2026-11-01T00:00:00Z');
  const newer = new Date('2026-12-01T00:00:00Z');
  await utimes(path.join(codexDir, 'DevToolsActivePort'), older, older);
  await utimes(path.join(chatgptDir, 'DevToolsActivePort'), newer, newer);
  assert.deepEqual(await readActivePorts(home), ['54321', '61234']);
});

test('resolveCodexEndpoint falls back past stale ports and ignores incomplete targets', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'codex-cdp-fallback-'));
  t.after(() => rm(home, { recursive: true, force: true }));

  const codexDir = path.join(home, 'Library/Application Support/Codex');
  const chatgptDir = path.join(home, 'Library/Application Support/ChatGPT');
  await Promise.all([mkdir(codexDir, { recursive: true }), mkdir(chatgptDir, { recursive: true })]);
  await writeFile(path.join(codexDir, 'DevToolsActivePort'), '61111\n');
  await writeFile(path.join(chatgptDir, 'DevToolsActivePort'), '62222\n');
  const newer = new Date('2026-12-02T00:00:00Z');
  const older = new Date('2026-12-01T00:00:00Z');
  await utimes(path.join(codexDir, 'DevToolsActivePort'), newer, newer);
  await utimes(path.join(chatgptDir, 'DevToolsActivePort'), older, older);

  const tried = [];
  const resolved = await resolveCodexEndpoint(undefined, {
    homeDir: home,
    fetchImpl: async url => {
      tried.push(url);
      if (url.includes(':61111/')) throw Error('ECONNREFUSED');
      return {
        ok: true,
        json: async () => [
          { type: 'page', url: 'app://-/missing-ws' },
          { type: 'page', webSocketDebuggerUrl: 'ws://127.0.0.1:62222/devtools/page/no-url' },
          { type: 'page', url: 'app://-/codex', webSocketDebuggerUrl: 'ws://127.0.0.1:62222/devtools/page/1' }
        ]
      };
    }
  });

  assert.deepEqual(tried, [
    'http://127.0.0.1:61111/json/list',
    'http://127.0.0.1:62222/json/list'
  ]);
  assert.equal(resolved.port, '62222');
  assert.equal(resolved.targets.length, 1);
  assert.equal(resolved.targets[0].url, 'app://-/codex');
});
