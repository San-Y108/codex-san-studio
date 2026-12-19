import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readActivePort, readActivePorts, resolveCodexEndpoint } from '../desktop/cdp.mjs';
import {
  findWindowsCodexProcesses,
  launchWindowsCodexWithCdp,
  parseMsixDiscoveryOutput,
  quoteWindowsArg,
} from '../desktop/win32.mjs';


test('findWindowsCodexProcesses filters Electron helpers, preview profiles, and Codex CLI binaries', () => {
  const nowMs = Date.parse('2026-12-03T10:00:10.000Z');
  const raw = JSON.stringify([
    {
      pid: 1001,
      name: 'Codex.exe',
      executablePath: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\Codex.exe',
      commandLine: '"C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\Codex.exe"',
      creationMs: nowMs - 4000
    },
    {
      pid: 1002,
      name: 'Codex.exe',
      executablePath: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\Codex.exe',
      commandLine: '"C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\Codex.exe" --type=renderer --field-trial-handle=1',
      creationMs: nowMs - 4000
    },
    {
      pid: 1003,
      name: 'Codex.exe',
      executablePath: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\Codex.exe',
      commandLine: '"C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\Codex.exe" --type=gpu-process',
      creationMs: nowMs - 4000
    },
    {
      pid: 1004,
      name: 'codex.exe',
      executablePath: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\resources\\codex.exe',
      commandLine: '"C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\resources\\codex.exe" app-server',
      creationMs: nowMs - 3000
    },
    {
      pid: 1005,
      name: 'codex.exe',
      executablePath: 'C:\\Users\\Alice\\.cargo\\bin\\codex.exe',
      commandLine: 'codex.exe exec "fix tests"',
      creationMs: nowMs - 2000
    },
    {
      pid: 1006,
      name: 'Codex.exe',
      executablePath: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\Codex.exe',
      commandLine: '"C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\Codex.exe" --user-data-dir=C:\\Temp\\preview --remote-debugging-port=9222',
      creationMs: nowMs - 2000
    },
    {
      pid: 1007,
      name: 'Codex.exe',
      executablePath: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\Codex.exe',
      commandLine: '"C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\Codex.exe" --remote-debugging-address=127.0.0.1 --remote-debugging-port=0',
      creationMs: nowMs - 8000
    }
  ]);

  const procs = findWindowsCodexProcesses(raw, null, nowMs);
  assert.deepEqual(
    procs.map(p => ({ pid: p.pid, hasCdp: p.hasCdp, cdpPort: p.cdpPort, elapsed: p.elapsedSeconds })),
    [
      { pid: 1001, hasCdp: false, cdpPort: undefined, elapsed: 4 },
      { pid: 1007, hasCdp: true, cdpPort: '0', elapsed: 8 }
    ]
  );
});

test('findWindowsCodexProcesses matches MSIX package across version updates and handles single JSON object', () => {
  const target = {
    kind: 'msix',
    packageName: 'OpenAI.Codex',
    packageFamilyName: 'OpenAI.Codex_2p2nqsd0c76g0',
    relativeExecutable: 'app\\Codex.exe',
    executablePath: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\Codex.exe',
    exeName: 'Codex.exe'
  };
  const nowMs = Date.parse('2026-12-03T10:00:20.000Z');
  // PowerShell 5.1 can emit a single JSON object when only one process matches.
  const singleJson = JSON.stringify({
    pid: 2048,
    name: 'Codex.exe',
    executablePath: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.4.0_x64__2p2nqsd0c76g0\\app\\Codex.exe',
    commandLine: '"C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.4.0_x64__2p2nqsd0c76g0\\app\\Codex.exe" --remote-debugging-port=9222',
    CreationDate: '20261203100015.000000+000'
  });

  const procs = findWindowsCodexProcesses(singleJson, target, nowMs);
  assert.equal(procs.length, 1);
  assert.equal(procs[0].pid, 2048);
  assert.equal(procs[0].hasCdp, true);
  assert.equal(procs[0].cdpPort, '9222');
  assert.equal(procs[0].elapsedSeconds, 5);
});

test('parseMsixDiscoveryOutput prefers OpenAI.Codex and resolves execution alias paths', () => {
  const raw = JSON.stringify([
    {
      packageName: 'OpenAI.ChatGPT-Desktop',
      packageFamilyName: 'OpenAI.ChatGPT-Desktop_2p2nqsd0c76g0',
      installLocation: 'C:\\Program Files\\WindowsApps\\OpenAI.ChatGPT-Desktop_1.0.0_x64__2p2nqsd0c76g0',
      appId: 'ChatGPT',
      relativeExecutable: 'app\\ChatGPT.exe',
      executionAlias: ''
    },
    {
      packageName: 'OpenAI.Codex',
      packageFamilyName: 'OpenAI.Codex_2p2nqsd0c76g0',
      installLocation: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3_x64__2p2nqsd0c76g0',
      appId: 'App',
      relativeExecutable: 'app\\Codex.exe',
      executionAlias: 'CodexDesktop.exe'
    }
  ]);

  const targets = parseMsixDiscoveryOutput(raw, { localAppData: 'C:\\Users\\Alice\\AppData\\Local' });
  assert.equal(targets.length, 2);
  assert.equal(targets[0].packageName, 'OpenAI.Codex');
  assert.equal(targets[0].executablePath, 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3_x64__2p2nqsd0c76g0\\app\\Codex.exe');
  assert.equal(targets[0].exeName, 'Codex.exe');
  assert.equal(targets[0].executionAliasPath, path.join('C:\\Users\\Alice\\AppData\\Local', 'Microsoft', 'WindowsApps', 'CodexDesktop.exe'));
  assert.equal(targets[1].packageName, 'OpenAI.ChatGPT-Desktop');
  assert.equal(targets[1].executionAliasPath, undefined);
});

test('readActivePorts discovers Windows AppData and MSIX virtualized DevToolsActivePort files', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'codex-win32-cdp-'));
  t.after(() => rm(home, { recursive: true, force: true }));

  const env = {
    APPDATA: path.join(home, 'AppData', 'Roaming'),
    LOCALAPPDATA: path.join(home, 'AppData', 'Local')
  };

  assert.equal(await readActivePort(home, { platform: 'win32', env }), undefined);

  const msixDir = path.join(env.LOCALAPPDATA, 'Packages', 'OpenAI.Codex_2p2nqsd0c76g0', 'LocalCache', 'Roaming', 'Codex', 'web', 'chatgpt-desktop');
  await mkdir(msixDir, { recursive: true });
  await writeFile(path.join(msixDir, 'DevToolsActivePort'), '64242\n/devtools/browser/msix\n');
  assert.equal(await readActivePort(home, { platform: 'win32', env }), '64242');

  const roamingDir = path.join(env.APPDATA, 'Codex');
  await mkdir(roamingDir, { recursive: true });
  await writeFile(path.join(roamingDir, 'DevToolsActivePort'), '52345\n/devtools/browser/roaming\n');

  const older = new Date('2026-11-01T00:00:00Z');
  const newer = new Date('2026-12-01T00:00:00Z');
  await utimes(path.join(roamingDir, 'DevToolsActivePort'), older, older);
  await utimes(path.join(msixDir, 'DevToolsActivePort'), newer, newer);

  assert.deepEqual(await readActivePorts(home, { platform: 'win32', env }), ['64242', '52345']);

  const resolved = await resolveCodexEndpoint(undefined, {
    homeDir: home,
    platform: 'win32',
    env,
    fetchImpl: async url => {
      if (url.includes(':64242/')) throw Error('ECONNREFUSED');
      return {
        ok: true,
        json: async () => [
          { type: 'page', url: 'app://-/codex', webSocketDebuggerUrl: 'ws://127.0.0.1:52345/devtools/page/1' }
        ]
      };
    }
  });
  assert.equal(resolved.port, '52345');
  assert.equal(resolved.targets.length, 1);
});

test('launchWindowsCodexWithCdp falls back cleanly when AppExecutionAlias spawn fails with EACCES', async () => {
  const target = {
    kind: 'msix',
    packageName: 'OpenAI.Codex',
    packageFamilyName: 'OpenAI.Codex_2p2nqsd0c76g0',
    appId: 'App',
    relativeExecutable: 'app\\Codex.exe',
    executablePath: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.0.0_x64__2p2nqsd0c76g0\\app\\Codex.exe',
    exeName: 'Codex.exe',
    executionAliasPath: 'C:\\Users\\Alice\\AppData\\Local\\Microsoft\\WindowsApps\\Codex.exe'
  };

  const failingSpawn = () => {
    const child = new EventEmitter();
    queueMicrotask(() => child.emit('error', Object.assign(Error('EACCES'), { code: 'EACCES' })));
    return child;
  };

  // Fallback to PowerShell Start-Process on the AppExecutionAlias.
  const psCalls = [];
  const res1 = await launchWindowsCodexWithCdp(target, '0', {
    fileExistsImpl: async () => true,
    spawnImpl: failingSpawn,
    runPowerShellImpl: async (script, env) => { psCalls.push({ script, env }); return ''; }
  });
  assert.equal(res1.method, 'alias-shell');
  assert.equal(psCalls.length, 1);
  assert.match(psCalls[0].script, /Start-Process/);
  assert.equal(psCalls[0].env.PT_EXE, target.executionAliasPath);
  assert.equal(psCalls[0].env.PT_ARGS, '--remote-debugging-address=127.0.0.1 --remote-debugging-port=0');

  // If Start-Process on the alias also fails, fall back to Invoke-CommandInDesktopPackage.
  const psCalls2 = [];
  const res2 = await launchWindowsCodexWithCdp(target, '9222', {
    fileExistsImpl: async () => true,
    spawnImpl: failingSpawn,
    runPowerShellImpl: async (script, env) => {
      psCalls2.push({ script, env });
      if (script.includes('Start-Process')) throw Error('alias failed');
      return '';
    }
  });
  assert.equal(res2.method, 'desktop-package');
  assert.equal(psCalls2.length, 2);
  assert.match(psCalls2[1].script, /Invoke-CommandInDesktopPackage/);
  assert.equal(psCalls2[1].env.PT_PFN, 'OpenAI.Codex_2p2nqsd0c76g0');
});

test('findWindowsCodexProcesses recognizes quoted --remote-debugging-port arguments', () => {
  const nowMs = Date.parse('2026-12-03T10:00:10.000Z');
  const procs = findWindowsCodexProcesses([
    {
      pid: 3001,
      name: 'Codex.exe',
      executablePath: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\Codex.exe',
      commandLine: '"C:\\Program Files\\WindowsApps\\OpenAI.Codex_1.2.3.0_x64__2p2nqsd0c76g0\\app\\Codex.exe" "--remote-debugging-address=127.0.0.1" "--remote-debugging-port=0"',
      creationMs: nowMs - 2000
    }
  ], null, nowMs);
  assert.equal(procs.length, 1);
  assert.equal(procs[0].hasCdp, true);
  assert.equal(procs[0].cdpPort, '0');
});
