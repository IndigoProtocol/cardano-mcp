#!/usr/bin/env node
// Smoke test for the published package.
//
// Packs the built package, installs the tarball into an empty folder (the way
// `npx @indigoprotocol/cardano-mcp` would) and starts the installed server
// over stdio with NO seed phrase and NO chain provider keys in its
// environment.
//
// The server loads its wallet before it connects the transport, so without
// SEED_PHRASE it must exit at once with code 1 and a clear message. That is
// what this test expects. Reaching that message proves the bundle, its
// external runtime dependencies and the WASM files all load from the tarball:
// a missing module or WASM file fails earlier with a different error. If the
// server is ever changed to start without a seed, the test instead requires
// it to answer `initialize` and list the expected tools.
//
// The test never signs or submits a transaction and never contacts a chain
// provider: with no seed the server stops before Lucid is created.
//
// Usage: npm run build && npm run smoke

import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const TIMEOUT_MS = 60_000;
const NO_SEED_MESSAGE = 'Please specify your seed phrase';
const EXPECTED_FILES = [
  'dist/index.js',
  'dist/cardano_multiplatform_lib_bg.wasm',
  'dist/uplc_tx_bg.wasm',
  'dist/cardano_message_signing_bg.wasm',
];
const EXPECTED_TOOLS = [
  'submit_transaction',
  'get_addresses',
  'get_utxos',
  'get_balances',
  'get_adahandles',
  'get_stake_delegation',
];

class SmokeFailure extends Error {}
const fail = (message) => {
  throw new SmokeFailure(message);
};

if (!existsSync(join(ROOT, 'dist', 'index.js'))) {
  console.error('smoke: dist/index.js not found. Run `npm run build` first.');
  process.exit(1);
}

const work = mkdtempSync(join(tmpdir(), 'cardano-mcp-smoke-'));
let child;

try {
  console.log(`smoke: packing ${pkg.name}@${pkg.version}`);
  const packOut = execFileSync('npm', ['pack', '--json', '--pack-destination', work], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const [packed] = JSON.parse(packOut);
  const packedFiles = packed.files.map((f) => f.path);

  for (const file of EXPECTED_FILES) {
    if (!packedFiles.includes(file)) fail(`${file} is missing from the package`);
  }
  const leaked = packedFiles.filter((f) => /(^|\/)\.env($|\.)/.test(f));
  if (leaked.length) fail(`the package contains env files: ${leaked.join(', ')}`);

  const app = join(work, 'app');
  mkdirSync(app);
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'smoke', private: true }));
  console.log('smoke: installing the tarball into an empty folder');
  execFileSync(
    'npm',
    ['install', '--no-audit', '--no-fund', '--loglevel=error', join(work, packed.filename)],
    { cwd: app, stdio: ['ignore', 'inherit', 'inherit'] },
  );
  const installed = join(app, 'node_modules', ...pkg.name.split('/'));

  // A clean environment: no SEED_PHRASE, no BLOCKFROST_PROJECT_ID, no
  // KUPO_URL/OGMIOS_URL, and HOME pointed at the empty work folder, so neither
  // a developer's shell nor a CI secret can reach the server.
  const env = { PATH: process.env.PATH, HOME: work };
  child = spawn(process.execPath, ['--no-warnings', join(installed, 'dist', 'index.js')], {
    cwd: app,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stderr = '';
  child.stderr.on('data', (d) => (stderr += d));

  const pending = new Map();
  let buffer = '';
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue; // stray output on stdout; only JSON-RPC lines matter
      }
      if (msg.id !== undefined && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
  });

  const exited = new Promise((res) =>
    child.on('exit', (code, signal) => res({ exited: true, code, signal })),
  );
  const timeout = new Promise((_, reject) =>
    setTimeout(
      () => reject(new SmokeFailure(`no answer and no exit within ${TIMEOUT_MS / 1000}s\n${stderr}`)),
      TIMEOUT_MS,
    ).unref(),
  );

  let nextId = 1;
  const request = (method, params = {}) => {
    const id = nextId++;
    const answer = new Promise((res) => pending.set(id, res));
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    return Promise.race([answer, exited, timeout]);
  };
  child.stdin.on('error', () => {}); // the server may exit before reading stdin

  const init = await request('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'cardano-mcp-smoke', version: '1.0.0' },
  });

  if (init.exited) {
    // Expected today: no seed, so the wallet cannot load.
    const err = stderr.trim();
    if (init.code !== 1) fail(`server exited with code ${init.code} (signal ${init.signal})\n${err}`);
    if (!err.includes(NO_SEED_MESSAGE)) {
      fail(`server exited without the "${NO_SEED_MESSAGE}" error, so it broke earlier:\n${err}`);
    }
    if (/\n\s+at /.test(err)) fail(`server printed a stack trace instead of a clean error:\n${err}`);
    console.log(
      `smoke: OK: ${pkg.name}@${pkg.version} installed from the tarball, loaded its bundle and WASM, ` +
        `and exited cleanly without a seed: "${err}"`,
    );
  } else {
    if (init.error) fail(`initialize returned an error: ${JSON.stringify(init.error)}`);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const list = await request('tools/list');
    if (list.exited) fail(`server exited during tools/list (code ${list.code})\n${stderr}`);
    if (list.error) fail(`tools/list returned an error: ${JSON.stringify(list.error)}`);
    const names = (list.result?.tools ?? []).map((t) => t.name);
    const missing = EXPECTED_TOOLS.filter((n) => !names.includes(n));
    if (missing.length) fail(`tools/list is missing: ${missing.join(', ')}`);
    console.log(`smoke: OK: server started without a seed and listed ${names.length} tools`);
  }
} catch (err) {
  console.error(`smoke: FAIL: ${err instanceof SmokeFailure ? err.message : err.stack || err}`);
  process.exitCode = 1;
} finally {
  child?.kill();
  rmSync(work, { recursive: true, force: true });
}
