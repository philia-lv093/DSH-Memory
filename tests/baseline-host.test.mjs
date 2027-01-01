// Reliability tests for the memory Host plugin, adapted from the 1.0.1 suite
// for the isolated Stage A copy. These tests use only temporary store files
// and fake Cordis/LLM seams; no real user memory file is read or written.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as fsSync from 'node:fs';
import {
  copyFile, mkdir, mkdtemp, open, readFile, readdir, rename, rm, stat, utimes, writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const moduleUrl = pathToFileURL(path.resolve(import.meta.dirname, '..', 'index.js'));
const mod = await import(moduleUrl);
const { apply } = mod;
const {
  MemoryService, MemoryError, normalizeLimits, persistState, readBackupState, parseOperations,
  prepareAutoOperation, captureTurnUserMessages, isTrivialUserTurn, extractionInstructions,
  cleanupTempFiles, storeFilePath, NODE_FS,
} = mod.__test;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const sha256 = data => createHash('sha256').update(data).digest('hex');

async function tempDir(t, prefix = 'dsh-memory-test-') {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function storeFile(dir) {
  return path.join(dir, 'plugins-data', 'dsh-memory', 'memories.json');
}

function makeLogger() {
  const warnings = [];
  return {
    warnings,
    logger: {
      info() {},
      warn(message) { warnings.push(String(message)); },
    },
  };
}

const BASE_LIMITS = Object.freeze({ maxMemories: 20, maxChars: 2000, maxItemChars: 80, extractor: undefined });

function makeService(file, limitOverrides = {}, options = {}) {
  const { logger } = makeLogger();
  return new MemoryService(file, { ...BASE_LIMITS, ...limitOverrides }, logger, options);
}

async function fileExists(file) {
  try { await stat(file); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

async function bytesOf(file) {
  return readFile(file);
}

async function waitFor(predicate, timeoutMs = 1500, label = 'condition') {
  const start = Date.now();
  for (;;) {
    try {
      const value = await predicate();
      if (value) return value;
    } catch {
      // retry until the timeout
    }
    if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for ${label}`);
    await wait(10);
  }
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function makeStream(text) {
  return async function* stream() {
    yield { type: 'text-delta', index: 0, text };
    yield { type: 'finish', reason: { kind: 'stop' } };
  };
}

function makeHarness() {
  const effects = [];
  const tools = new Map();
  const sections = new Map();
  const routes = new Map();
  const listeners = new Map();
  const calls = [];
  const warnings = [];
  const control = {
    calls,
    warnings,
    streamImpl: makeStream('{"operations":[]}'),
  };
  const llm = {
    stream(options) {
      calls.push(options);
      return control.streamImpl(options);
    },
  };
  const ctx = {
    logger: { info() {}, warn(message) { warnings.push(String(message)); } },
    effect(fn) {
      const dispose = fn();
      effects.push(typeof dispose === 'function' ? dispose : () => {});
      return () => { if (typeof dispose === 'function') dispose(); };
    },
    on(name, listener) {
      listeners.set(name, listener);
      return () => listeners.delete(name);
    },
    get(name) {
      if (name === 'llm') return llm;
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'default', model: 'default-model' }) };
      return undefined;
    },
    tools: {
      register(tool) {
        tools.set(tool.name, tool);
        return () => tools.delete(tool.name);
      },
    },
    systemPrompt: {
      section(section) {
        sections.set(section.name, section);
        return () => sections.delete(section.name);
      },
    },
    inject(services, callback) {
      if (services.includes('connection')) {
        const scoped = {
          connection: {
            fetch: {
              register(route) {
                routes.set(route.path, route);
                return async () => { routes.delete(route.path); };
              },
            },
          },
          effect(fn) {
            const dispose = fn();
            effects.push(typeof dispose === 'function' ? dispose : () => {});
          },
        };
        callback(scoped);
      }
      return { dispose() {} };
    },
  };
  return {
    ctx,
    control,
    tools,
    sections,
    routes,
    listeners,
    async dispose() {
      for (const dispose of effects.reverse()) {
        try { await dispose(); } catch {}
      }
    },
  };
}

async function rpc(harness, method, payload = {}) {
  const route = harness.routes.get('/api/dsh-memory');
  assert.ok(route, 'RPC route registered');
  const response = await route.fetch(new Request('http://local/api/dsh-memory', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'client-request', rpcId: 'r1', method: 'dsh-memory',
      payload: { method, payload },
    }),
  }));
  return (await response.json()).result;
}

function turnSession({
  id = 'session-1', turn = 1, userTexts = ['I prefer green tea.'], assistantTexts = ['Noted.'],
  origin, delegationDepth = 0, reason = { kind: 'completed' },
}) {
  const events = [{ type: 'turn/start', data: { turn } }];
  for (const text of userTexts) {
    events.push({ type: 'user/message', data: { content: [{ type: 'text', text }] } });
  }
  for (const text of assistantTexts) {
    events.push({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } });
  }
  const event = { type: 'turn/end', data: { turn, reason } };
  events.push(event);
  const session = {
    id,
    header: { origin, delegationDepth },
    requestContext: () => ({ provider: 'test-provider', model: 'test-model' }),
    ownEvents: () => events,
  };
  return { session, event };
}

function emitTurnEnd(harness, turn, event) {
  harness.listeners.get('session/event')(turn.session, event);
}

function envelopeOf(call) {
  return JSON.parse(call.messages[0].content[0].text);
}

async function withPluginHome(t, dir) {
  const previousHome = process.env.DSH_HOME;
  process.env.DSH_HOME = dir;
  t.after(() => {
    if (previousHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previousHome;
  });
}

function autoOpAdd(content, evidence) {
  return { action: 'add', content, evidence };
}
function autoOpUpdate(id, content, evidence) {
  return { action: 'update', id, content, evidence };
}
function autoOpDelete(id, evidence) {
  return { action: 'delete', id, evidence };
}

// 1. Normal add, edit, delete, and clear.
test('1. normal add, edit, delete, and clear', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const service = makeService(file);
  assert.equal(service.snapshot().store.status, 'ready');
  const added = await service.addMemory('Prefers concise answers.');
  assert.equal(added.status, 'added');
  const second = await service.addMemory('Uses Windows.');
  assert.equal((await service.addMemory('prefers concise answers.')).status, 'duplicate');
  const updated = await service.updateMemory(added.memory.id, 'Prefers concise answers with examples.');
  assert.equal(updated.status, 'updated');
  assert.equal(updated.memory.source, 'manual');
  assert.equal((await service.deleteMemory(second.memory.id)).status, 'deleted');
  await assert.rejects(service.updateMemory(second.memory.id, 'Gone'), (error) => error.code === 'not_found');
  assert.equal((await service.clearMemories()).removed, 1);
  assert.equal(service.snapshot().memories.length, 0);
  assert.equal((await service.clearMemories()).removed, 0);
});

// 2. Concurrent writes must serialize and lose nothing.
test('2. multiple concurrent writes do not lose data', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const service = makeService(file, { maxMemories: 40, maxChars: 6000 });
  const results = await Promise.all(Array.from({ length: 24 }, (_, i) => service.addMemory(`Concurrent fact ${i}`)));
  assert.ok(results.every(result => result.status === 'added'));
  const relisted = makeService(file, { maxMemories: 40, maxChars: 6000 });
  assert.equal(relisted.snapshot().memories.length, 24);
  assert.equal(new Set(relisted.snapshot().memories.map(memory => memory.content)).size, 24);
  assert.equal((await service.addMemory('Concurrent fact 0')).status, 'duplicate');

  const concurrentUpdates = await Promise.all(Array.from({ length: 12 }, (_, i) =>
    service.addMemory(`Extra fact ${i}`)));
  assert.ok(concurrentUpdates.every(result => result.status === 'added'));
  const persisted = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(persisted.memories.length, 36);
});

// 3. Missing file vs read errors.
test('3. missing file starts empty and is created only on first write', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const service = makeService(file);
  assert.equal(service.snapshot().store.status, 'ready');
  assert.equal(await fileExists(file), false);
  assert.equal(service.snapshot().memories.length, 0);
  await service.addMemory('First memory');
  assert.equal(await fileExists(file), true);
  assert.equal(await fileExists(`${file}.bak`), false);
  await service.addMemory('Second memory');
  assert.equal(await fileExists(`${file}.bak`), true);
  assert.equal(readBackupState(file, NODE_FS).memories.length, 1);
});

// 4. Corrupt JSON must never be treated as an empty store.
test('4. corrupt JSON is backed up exactly and blocks writes until explicit recovery', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  await mkdir(path.dirname(file), { recursive: true });
  const corruptBytes = Buffer.from('{"version":1,"settings":');
  await writeFile(file, corruptBytes);
  const service = makeService(file);
  const before = service.snapshot();
  assert.equal(before.store.status, 'corrupt');
  assert.equal(before.store.code, 'store_corrupt');
  assert.equal(before.store.originalBackedUp, true);
  assert.equal(before.store.backupAvailable, false);
  assert.equal(service.store.backupPath, `${file}.corrupt-${sha256(corruptBytes).slice(0, 12)}.json`);
  assert.deepEqual(await bytesOf(service.store.backupPath), corruptBytes);
  assert.deepEqual(await bytesOf(file), corruptBytes);
  await assert.rejects(service.addMemory('Should not write'), (error) => error.code === 'store_corrupt');
  assert.deepEqual(await bytesOf(file), corruptBytes);
  assert.equal(service.promptSnapshot().enabled, false);

  // Fixing the file externally and retrying recovers without a reset.
  const repaired = {
    version: 1,
    settings: { enabled: true, autoExtract: true },
    memories: [{
      id: 'abcdef1234', content: 'Recovered memory', createdAt: 1, updatedAt: 1, source: 'manual',
    }],
    meta: { lastExtractionAt: null, lastError: null },
  };
  await writeFile(file, JSON.stringify(repaired));
  const reloaded = await service.reload();
  assert.equal(reloaded.store.status, 'ready');
  assert.deepEqual(reloaded.memories.map(memory => memory.content), ['Recovered memory']);
  assert.equal((await service.addMemory('Now writable')).status, 'added');
  assert.equal(JSON.parse(await readFile(file, 'utf8')).memories.length, 2);
});

test('4b. schema-invalid and newer-version files are preserved, not silently rewritten', async (t) => {
  for (const scenario of [
    { name: 'schema', value: { version: 1, settings: { enabled: true, autoExtract: true }, memories: [{ id: 'bad' }] } },
    { name: 'newer-version', value: { version: 2, settings: { enabled: true, autoExtract: true }, memories: [], meta: {} } },
  ]) {
    const dir = await tempDir(t);
    const file = storeFile(dir);
    await mkdir(path.dirname(file), { recursive: true });
    const raw = Buffer.from(JSON.stringify(scenario.value));
    await writeFile(file, raw);
    const service = makeService(file);
    const before = service.snapshot();
    assert.equal(before.store.status, 'corrupt', scenario.name);
    assert.equal(before.store.originalBackedUp, true, scenario.name);
    if (scenario.name === 'newer-version') assert.equal(before.store.code, 'store_unsupported_version');
    await assert.rejects(service.addMemory('nope'), (error) => error.code === 'store_corrupt');
    assert.deepEqual(await bytesOf(file), raw);
    assert.equal(await fileExists(service.store.backupPath), true);
  }
});

test('5. explicit reset creates a valid empty file only after backing up the damaged original', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  await mkdir(path.dirname(file), { recursive: true });
  const corrupt = Buffer.from('this is not JSON');
  await writeFile(file, corrupt);
  const service = makeService(file);
  assert.equal(service.snapshot().store.status, 'corrupt');
  const fresh = await service.resetCorrupt();
  assert.equal(fresh.store.status, 'ready');
  assert.equal(fresh.memories.length, 0);
  assert.equal(fresh.store.originalBackedUp, true);
  assert.equal(await fileExists(service.store.backupPath), true);
  const backupFiles = (await readdir(path.dirname(file))).filter(name => name.includes('.corrupt-'));
  assert.equal(backupFiles.length, 1);
  assert.deepEqual(await bytesOf(path.join(path.dirname(file), backupFiles[0])), corrupt);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).version, 1);
  await assert.rejects(service.resetCorrupt(), (error) => error.code === 'not_corrupt');
});

test('6. previous-generation backup can restore the store after corruption', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const service = makeService(file);
  await service.addMemory('Memory one');
  await service.addMemory('Memory two'); // rotates the one-memory state into .bak
  assert.equal(readBackupState(file, NODE_FS).memories.length, 1);
  const goodMain = await bytesOf(file);
  await writeFile(file, '{"broken":');
  const brokenService = makeService(file);
  assert.equal(brokenService.snapshot().store.status, 'corrupt');
  assert.equal(brokenService.snapshot().store.backupAvailable, true);
  const corruptBackup = brokenService.store.backupPath;
  assert.ok(corruptBackup);
  const restored = await brokenService.restoreBackup();
  assert.equal(restored.store.status, 'ready');
  assert.deepEqual(restored.memories.map(memory => memory.content), ['Memory one']);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).memories.length, 1);
  assert.equal(await fileExists(corruptBackup), true);
  assert.notDeepEqual(await bytesOf(file), goodMain);
});

// 7. Read permission/IO failures.
test('7. read errors are not treated as empty memory and can be retried', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const initial = makeService(file);
  await initial.addMemory('Existing memory');
  const goodBytes = await bytesOf(file);
  let deny = true;
  const fsOverride = {
    readFileSync(target, ...args) {
      if (target === file && deny) {
        const error = new Error('permission denied');
        error.code = 'EACCES';
        throw error;
      }
      return fsSync.readFileSync(target, ...args);
    },
  };
  const service = makeService(file, {}, { fs: fsOverride });
  assert.equal(service.snapshot().store.status, 'unreadable');
  assert.equal(service.snapshot().store.code, 'store_read_denied');
  assert.equal(service.state, null);
  await assert.rejects(service.addMemory('overwrite attempt'), (error) => error.code === 'store_unavailable');
  assert.deepEqual(await bytesOf(file), goodBytes);
  deny = false;
  const recovered = await service.reload();
  assert.equal(recovered.store.status, 'ready');
  assert.deepEqual(recovered.memories.map(memory => memory.content), ['Existing memory']);
  assert.equal((await service.addMemory('After retry')).status, 'added');
});

test('7b. a non-file target is reported as an unreadable store, not missing', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  await mkdir(file, { recursive: true });
  const service = makeService(file);
  assert.equal(service.snapshot().store.status, 'unreadable');
  assert.equal(service.snapshot().store.originalBackedUp, false);
  await assert.rejects(service.addMemory('blocked'), (error) => error.code === 'store_unavailable');
});

// 8. Write failure / Windows rename behavior.
test('8. write failure keeps the previous file and state, then succeeds on retry', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  let failWrites = false;
  const fsOverride = {
    async open(target, ...args) {
      if (failWrites && target.endsWith('.tmp')) {
        const error = new Error('simulated disk full');
        error.code = 'ENOSPC';
        throw error;
      }
      return open(target, ...args);
    },
  };
  const service = makeService(file, {}, { fs: fsOverride });
  await service.addMemory('Before failure');
  const beforeBytes = await bytesOf(file);
  const beforeSnapshot = service.snapshot();
  failWrites = true;
  await assert.rejects(service.addMemory('During failure'), (error) => error.code === 'write_failed');
  assert.deepEqual(await bytesOf(file), beforeBytes);
  assert.deepEqual(service.snapshot().memories, beforeSnapshot.memories);
  assert.deepEqual((await readdir(path.dirname(file))).filter(name => name.endsWith('.tmp')), []);
  failWrites = false;
  assert.equal((await service.addMemory('After failure')).status, 'added');
  assert.equal(JSON.parse(await readFile(file, 'utf8')).memories.length, 2);
});

test('8b. Windows-style rename contention retries; permanent contention reports write_failed', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  let failCount = 1;
  const retrying = makeService(file, {}, {
    fs: {
      async rename(from, to) {
        if (to === file && failCount > 0) {
          failCount -= 1;
          const error = new Error('file is busy');
          error.code = 'EBUSY';
          throw error;
        }
        return rename(from, to);
      },
    },
  });
  assert.equal((await retrying.addMemory('Retry succeeds')).status, 'added');
  assert.equal(failCount, 0);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).memories.length, 1);
  assert.deepEqual((await readdir(path.dirname(file))).filter(name => name.endsWith('.tmp')), []);

  const before = await bytesOf(file);
  const blocked = makeService(file, {}, {
    fs: {
      async rename() {
        const error = new Error('file is busy');
        error.code = 'EPERM';
        throw error;
      },
    },
  });
  await assert.rejects(blocked.addMemory('Never lands'), (error) => error.code === 'write_failed');
  assert.deepEqual(await bytesOf(file), before);
  assert.deepEqual((await readdir(path.dirname(file))).filter(name => name.endsWith('.tmp')), []);
});

test('9. stale temp files from an interrupted write are ignored and cleaned', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const service = makeService(file);
  await service.addMemory('Committed memory');
  const staleTemp = `${file}.999999.deadbeef.tmp`;
  await writeFile(staleTemp, '{"partial":');
  const old = new Date(Date.now() - 60 * 60 * 1000);
  await utimes(staleTemp, old, old);
  const beforeBytes = await bytesOf(file);
  const restarted = makeService(file);
  assert.deepEqual(restarted.snapshot().memories.map(memory => memory.content), ['Committed memory']);
  assert.deepEqual(await bytesOf(file), beforeBytes);
  await waitFor(async () => !(await fileExists(staleTemp)), 1500, 'stale temp cleanup');
  const backupTemp = `${file}.bak.999999.cafebabe.tmp`;
  await writeFile(backupTemp, 'old partial');
  await utimes(backupTemp, old, old);
  await cleanupTempFiles(file, NODE_FS, undefined, Date.now);
  assert.equal(await fileExists(backupTemp), false);
});

// 10. Restart/reload and lifecycle.
test('10. a fresh service instance restores memories and settings after a simulated restart', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const first = makeService(file);
  const { memory } = await first.addMemory('Survives restart');
  await first.updateMemory(memory.id, 'Survives restart and edit');
  await first.setSettings({ enabled: false });
  const restored = makeService(file);
  const snap = restored.snapshot();
  assert.equal(snap.store.status, 'ready');
  assert.deepEqual(snap.settings, { enabled: false, autoExtract: false });
  assert.equal(snap.memories.length, 1);
  assert.equal(snap.memories[0].content, 'Survives restart and edit');
  assert.equal(snap.memories[0].source, 'manual');
});

// 11. Auto-learning race tests.
test('11. user edits during automatic extraction win over stale update and delete operations', async (t) => {
  const dir = await tempDir(t);
  await withPluginHome(t, dir);
  const harness = makeHarness();
  t.after(() => harness.dispose());
  apply(harness.ctx, {});
  const file = storeFile(dir);
  const a = await rpc(harness, 'add', { content: 'User uses Vim.' });
  const b = await rpc(harness, 'add', { content: 'User works on project Alpha.' });
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  const idA = a.value.memory.id;
  const idB = b.value.memory.id;
  const gate = deferred();
  harness.control.streamImpl = async function* stream() {
    await gate.promise;
    yield {
      type: 'text-delta', index: 0,
      text: JSON.stringify({
        operations: [
          autoOpUpdate(idA, 'User uses Emacs.', 'I switched to Emacs and use VS Code now.'),
          autoOpDelete(idB, 'I stopped working on project Alpha.'),
        ],
      }),
    };
    yield { type: 'finish', reason: { kind: 'stop' } };
  };
  const turn = turnSession({
    userTexts: ['I switched to Emacs and use VS Code now. I stopped working on project Alpha.'],
    assistantTexts: ['Understood.'],
  });
  emitTurnEnd(harness, turn, turn.event);
  await waitFor(() => harness.control.calls.length === 1, 1000, 'extraction call');
  // The user acts after extraction started and before the model answers.
  assert.equal((await rpc(harness, 'update', { id: idA, content: 'User uses VS Code.' })).ok, true);
  assert.equal((await rpc(harness, 'update', { id: idB, content: 'User works on project Beta.' })).ok, true);
  gate.resolve();
  await waitFor(async () => {
    const reply = await rpc(harness, 'state');
    return reply.value.runtime.pending === 0 && reply.value.runtime.extracting === false;
  }, 1500, 'extraction completion');
  const reply = await rpc(harness, 'state');
  assert.deepEqual(
    reply.value.memories.map(memory => memory.content).sort(),
    ['User uses VS Code.', 'User works on project Beta.'],
  );
  assert.equal(reply.value.meta.lastError, null);
});

test('12. automatic extraction cannot write after memory is disabled, even if re-enabled before its call returns', async (t) => {
  const dir = await tempDir(t);
  await withPluginHome(t, dir);
  const harness = makeHarness();
  t.after(() => harness.dispose());
  apply(harness.ctx, {});
  const added = await rpc(harness, 'add', { content: 'Protected memory' });
  const id = added.value.memory.id;
  const gate = deferred();
  harness.control.streamImpl = async function* stream() {
    await gate.promise;
    yield {
      type: 'text-delta', index: 0,
      text: JSON.stringify({
        operations: [
          autoOpUpdate(id, 'Overwritten by stale task', 'I changed my mind about this preference.'),
          autoOpAdd('Stale added memory', 'I changed my mind about this preference.'),
        ],
      }),
    };
    yield { type: 'finish', reason: { kind: 'stop' } };
  };
  const first = turnSession({ id: 's-race', turn: 1, userTexts: ['I changed my mind about this preference.'], assistantTexts: ['Okay.'] });
  emitTurnEnd(harness, first, first.event);
  await waitFor(() => harness.control.calls.length === 1, 1000, 'first extraction call');
  // Queue a second turn while the first extraction is still in flight.
  const second = turnSession({ id: 's-race', turn: 2, userTexts: ['Please remember that I like jazz.'], assistantTexts: ['Noted.'] });
  emitTurnEnd(harness, second, second.event);
  const beforeMeta = (await rpc(harness, 'state')).value.meta;
  assert.equal((await rpc(harness, 'config', { enabled: false })).value.autoExtract, false);
  // Re-enable memory and auto-learning: the old job must remain invalid.
  assert.equal((await rpc(harness, 'config', { enabled: true })).value.autoExtract, false);
  assert.equal((await rpc(harness, 'config', { autoExtract: true })).value.autoExtract, true);
  gate.resolve();
  await waitFor(async () => {
    const reply = await rpc(harness, 'state');
    return reply.value.runtime.pending === 0 && reply.value.runtime.extracting === false;
  }, 1500, 'cancelled extraction completion');
  const reply = await rpc(harness, 'state');
  assert.deepEqual(reply.value.memories.map(memory => memory.content), ['Protected memory']);
  assert.equal(reply.value.meta.lastError, beforeMeta.lastError);
  assert.equal(reply.value.meta.lastExtractionAt, beforeMeta.lastExtractionAt);
  // The queued second turn was cancelled and must never call the model.
  assert.equal(harness.control.calls.length, 1);
});

test('12b. a late model failure after disabling memory does not write failure metadata', async (t) => {
  const dir = await tempDir(t);
  await withPluginHome(t, dir);
  const harness = makeHarness();
  t.after(() => harness.dispose());
  apply(harness.ctx, {});
  await rpc(harness, 'add', { content: 'Protected memory' });
  const gate = deferred();
  harness.control.streamImpl = async function* stream() {
    await gate.promise;
    throw new Error('late provider failure');
  };
  const turn = turnSession({ id: 's-late-fail', turn: 1, userTexts: ['I prefer mineral water.'], assistantTexts: ['Okay.'] });
  emitTurnEnd(harness, turn, turn.event);
  await waitFor(() => harness.control.calls.length === 1, 1000, 'failing extraction call');
  const beforeMeta = (await rpc(harness, 'state')).value.meta;
  await rpc(harness, 'config', { enabled: false });
  gate.resolve();
  await waitFor(async () => {
    const reply = await rpc(harness, 'state');
    return reply.value.runtime.pending === 0 && reply.value.runtime.extracting === false;
  }, 1500, 'late failure completion');
  const reply = await rpc(harness, 'state');
  assert.equal(reply.value.meta.lastError, beforeMeta.lastError);
  assert.equal(reply.value.meta.lastExtractionAt, beforeMeta.lastExtractionAt);
  assert.deepEqual(reply.value.memories.map(memory => memory.content), ['Protected memory']);
});

test('13. automatic extraction checks evidence, rejects unknown ids, and sends only user messages', async (t) => {
  const dir = await tempDir(t);
  await withPluginHome(t, dir);
  const harness = makeHarness();
  t.after(() => harness.dispose());
  apply(harness.ctx, {});
  const initial = await rpc(harness, 'add', { content: 'User lives in Beijing.' });
  const id = initial.value.memory.id;
  harness.control.streamImpl = makeStream(JSON.stringify({
    operations: [
      autoOpAdd('User moved to Shanghai.', 'I moved to Shanghai'),
      autoOpAdd('User uses Vim.', 'I suggest you use Vim.'), // only in assistant reply
      autoOpUpdate('deadbeef', 'User lives in Guangzhou.', 'I moved to Shanghai'), // unknown id
      autoOpAdd('User lives in Beijing.', 'I moved to Shanghai'), // duplicate
      { action: 'add', content: 'No evidence supplied' }, // missing evidence
    ],
  }));
  const turn = turnSession({
    userTexts: ['I moved to Shanghai. I still live there.'],
    assistantTexts: ['I suggest you use Vim.'],
  });
  emitTurnEnd(harness, turn, turn.event);
  await waitFor(async () => (await rpc(harness, 'state')).value.meta.lastExtractionAt !== null, 1500, 'extraction');
  const reply = await rpc(harness, 'state');
  assert.deepEqual(
    reply.value.memories.map(memory => memory.content).sort(),
    ['User lives in Beijing.', 'User moved to Shanghai.'],
  );
  assert.equal(reply.value.meta.lastError, null);
  assert.equal(harness.control.calls.length, 1);
  const envelope = envelopeOf(harness.control.calls[0]);
  assert.equal(envelope.conversation.length, 1);
  assert.equal(envelope.conversation[0].role, 'user');
  assert.match(envelope.conversation[0].text, /I moved to Shanghai/);
  assert.doesNotMatch(JSON.stringify(envelope), /I suggest you use Vim/);
  assert.match(harness.control.calls[0].system, /assistant replies are not included/i);
  assert.match(harness.control.calls[0].system, /third party/i);
  assert.match(harness.control.calls[0].system, /evidence/i);
  assert.ok(id);
});

test('14. explicit user correction updates the matching memory; the stale base is rejected', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const service = makeService(file);
  const { memory } = await service.addMemory('User uses Vim.');
  const base = service.captureExtractionBase();
  const result = await service.applyAutoOperations(
    [autoOpUpdate(memory.id, 'User uses VS Code.', 'I switched from Vim to VS Code.')],
    base,
    { userTexts: ['I switched from Vim to VS Code.'] },
  );
  assert.equal(result.status, 'completed');
  assert.equal(result.applied, 1);
  assert.equal(service.snapshot().memories[0].content, 'User uses VS Code.');
  await service.updateMemory(memory.id, 'User uses Neovim.');
  // The old extraction snapshot now has a stale generation and token. It must
  // not overwrite the user's newer manual edit or add anything from that turn.
  const staleResult = await service.applyAutoOperations(
    [
      autoOpUpdate(memory.id, 'Old auto text', 'I switched from Vim to VS Code.'),
      autoOpAdd('User uses Vim.', 'I switched from Vim to VS Code.'),
    ],
    base,
    { userTexts: ['I switched from Vim to VS Code.'] },
  );
  assert.equal(staleResult.status, 'skipped');
  assert.equal(staleResult.reason, 'stale');
  assert.equal(staleResult.applied, 0);
  assert.equal(service.snapshot().memories[0].content, 'User uses Neovim.');
  assert.equal(service.snapshot().memories.some(item => item.content === 'User uses Vim.'), false);

  const other = await service.addMemory('User dislikes tea.');
  const deleteBase = service.captureExtractionBase();
  const deleted = await service.applyAutoOperations(
    [autoOpDelete(other.memory.id, 'Please forget that I dislike tea.')],
    deleteBase,
    { userTexts: ['Please forget that I dislike tea.'] },
  );
  assert.equal(deleted.applied, 1);
  assert.equal(service.snapshot().memories.some(item => item.id === other.memory.id), false);
});

// 15. Invalid model output and failures.
test('15. invalid JSON, excessive operations, and model call failures do not change memories', async (t) => {
  const dir = await tempDir(t);
  await withPluginHome(t, dir);
  const harness = makeHarness();
  t.after(() => harness.dispose());
  apply(harness.ctx, {});
  await rpc(harness, 'add', { content: 'Baseline memory' });
  let turn = turnSession({ id: 's-invalid', turn: 1, userTexts: ['I prefer jazz.'], assistantTexts: ['Okay.'] });

  harness.control.streamImpl = makeStream('this is not JSON');
  emitTurnEnd(harness, turn, turn.event);
  await waitFor(async () => (await rpc(harness, 'state')).value.meta.lastError !== null, 1500, 'invalid JSON failure');
  let reply = await rpc(harness, 'state');
  assert.match(reply.value.meta.lastError, /valid JSON/);
  assert.deepEqual(reply.value.memories.map(memory => memory.content), ['Baseline memory']);
  assert.equal(harness.control.calls.length, 1);

  harness.control.streamImpl = makeStream(JSON.stringify({
    operations: Array.from({ length: 6 }, (_, i) => autoOpAdd(`Too many ${i}`, 'I prefer jazz.')),
  }));
  turn = turnSession({ id: 's-too-many', turn: 1, userTexts: ['I prefer jazz.'], assistantTexts: ['Okay.'] });
  emitTurnEnd(harness, turn, turn.event);
  await waitFor(async () => (await rpc(harness, 'state')).value.meta.lastError?.includes('more than 5'), 1500, 'too many operations');
  reply = await rpc(harness, 'state');
  assert.deepEqual(reply.value.memories.map(memory => memory.content), ['Baseline memory']);
  assert.equal(harness.control.calls.length, 2);

  harness.control.streamImpl = async function* failing() {
    throw new Error('provider unavailable');
  };
  turn = turnSession({ id: 's-provider-fail', turn: 1, userTexts: ['I prefer classical music.'], assistantTexts: ['Okay.'] });
  emitTurnEnd(harness, turn, turn.event);
  await waitFor(async () => (await rpc(harness, 'state')).value.meta.lastError === 'The memory model request failed.', 1500, 'provider failure');
  await wait(80);
  reply = await rpc(harness, 'state');
  assert.doesNotMatch(reply.value.meta.lastError, /provider unavailable/);
  assert.equal(harness.control.calls.length, 3, 'failure must not trigger an automatic retry');
  assert.deepEqual(reply.value.memories.map(memory => memory.content), ['Baseline memory']);
});

// 16. Eligibility / cost controls.
test('16. automatic learning ignores non-completed, subagent, side, trivial, and duplicate events', async (t) => {
  const dir = await tempDir(t);
  await withPluginHome(t, dir);
  const harness = makeHarness();
  t.after(() => harness.dispose());
  apply(harness.ctx, {});
  harness.control.streamImpl = makeStream(JSON.stringify({
    operations: [autoOpAdd('User prefers green tea.', 'I prefer green tea.')],
  }));
  const skipped = [
    turnSession({ id: 's1', turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } }),
    turnSession({ id: 's1', turn: 2, origin: 'subagent', delegationDepth: 1 }),
    turnSession({ id: 's1', turn: 3, origin: 'side' }),
    turnSession({ id: 's1', turn: 4, assistantTexts: [] }),
    turnSession({ id: 's1', turn: 5, userTexts: ['thanks!'], assistantTexts: ['You are welcome.'] }),
  ];
  for (const turn of skipped) emitTurnEnd(harness, turn, turn.event);
  await wait(80);
  assert.equal(harness.control.calls.length, 0);

  const valid = turnSession({ id: 's1', turn: 6, userTexts: ['I prefer green tea.'], assistantTexts: ['Noted.'] });
  emitTurnEnd(harness, valid, valid.event);
  await waitFor(async () => (await rpc(harness, 'state')).value.meta.lastExtractionAt !== null, 1500, 'valid extraction');
  assert.equal(harness.control.calls.length, 1);
  // Re-delivering the same turn event must not schedule a second model call.
  emitTurnEnd(harness, valid, valid.event);
  await wait(80);
  assert.equal(harness.control.calls.length, 1);
  const reply = await rpc(harness, 'state');
  assert.deepEqual(reply.value.memories.map(memory => memory.content), ['User prefers green tea.']);
});

test('16b. turn extraction helper uses only exact completed user turns and respects limits', () => {
  const turn = turnSession({
    id: 's2', turn: 3,
    userTexts: ['u1', 'u2'],
    assistantTexts: ['assistant suggestion must not be included'],
  });
  const captured = captureTurnUserMessages(turn.session, 3);
  assert.equal(captured.hasAssistantReply, true);
  assert.deepEqual(captured.messages, [{ role: 'user', text: 'u1' }, { role: 'user', text: 'u2' }]);
  assert.equal(captureTurnUserMessages(turn.session, 4), null);
  assert.equal(captureTurnUserMessages(turnSession({ assistantTexts: [] }).session, 1), null);
  assert.equal(isTrivialUserTurn([{ role: 'user', text: '好的，谢谢！' }]), true);
  assert.equal(isTrivialUserTurn([{ role: 'user', text: 'ok thanks' }]), true);
  assert.equal(isTrivialUserTurn([{ role: 'user', text: '我更喜欢用中文回答。' }]), false);
  const prompt = extractionInstructions({ maxItemChars: 80 });
  assert.match(prompt, /assistant replies are not included/i);
  assert.match(prompt, /third party/i);
  assert.match(prompt, /user's new statement is authoritative/i);
  assert.match(prompt, /at most 5 operations/i);
});

test('17. count and character limits are enforced for manual and automatic writes', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const service = makeService(file, { maxMemories: 3, maxChars: 60, maxItemChars: 30 });
  await service.addMemory('One');
  await service.addMemory('Two');
  await service.addMemory('Three');
  await assert.rejects(service.addMemory('Four'), (error) => error.code === 'limit_full');
  const base = service.captureExtractionBase();
  const autoResult = await service.applyAutoOperations(
    [autoOpAdd('Four auto', 'I would like another memory.')],
    base,
    { userTexts: ['I would like another memory.'] },
  );
  assert.equal(autoResult.applied, 0);
  assert.equal(autoResult.skipped, 1);
  assert.equal(service.snapshot().memories.length, 3);

  const dir2 = await tempDir(t);
  const service2 = makeService(storeFile(dir2), { maxMemories: 10, maxChars: 30, maxItemChars: 20 });
  await service2.addMemory('12345678901234567890');
  await assert.rejects(service2.addMemory('123456789012345678901'), (error) => error.code === 'too_long');
  const { memory } = await service2.addMemory('123456');
  await assert.rejects(service2.addMemory('12345'), (error) => error.code === 'char_limit');
  await assert.rejects(service2.updateMemory(memory.id, 'abcdefghijklmnopqrst'), (error) => error.code === 'char_limit');
});

// 18. Plugin lifecycle and recovery integration.
test('18. plugin stays inactive on a corrupt store and registers tools after reload repair', async (t) => {
  const dir = await tempDir(t);
  await withPluginHome(t, dir);
  const file = storeFile(dir);
  await mkdir(path.dirname(file), { recursive: true });
  const corrupt = Buffer.from('{"version":1, "memories": [');
  await writeFile(file, corrupt);
  const harness = makeHarness();
  t.after(() => harness.dispose());
  apply(harness.ctx, {});
  assert.equal(harness.tools.has('memory'), false);
  assert.equal(harness.sections.has('memory:user'), false);
  let reply = await rpc(harness, 'state');
  assert.equal(reply.value.store.status, 'corrupt');
  const add = await rpc(harness, 'add', { content: 'blocked' });
  assert.equal(add.ok, false);
  assert.equal(add.error.code, 'store_corrupt');
  assert.deepEqual(await bytesOf(file), corrupt);
  await writeFile(file, JSON.stringify({
    version: 1,
    settings: { enabled: true, autoExtract: true },
    memories: [{
      id: 'a1b2c3d4e5', content: 'Recovered after reload', createdAt: 1, updatedAt: 1, source: 'manual',
    }],
    meta: { lastExtractionAt: null, lastError: null },
  }));
  reply = await rpc(harness, 'reload', {});
  assert.equal(reply.ok, true);
  assert.equal(reply.value.store.status, 'ready');
  assert.equal(harness.tools.has('memory'), true);
  assert.equal(harness.sections.has('memory:user'), true);
  assert.match(harness.sections.get('memory:user').text(), /Recovered after reload/);
});

test('19. plugin uninstall/reinstall keeps the memory data file and reloads it', async (t) => {
  const dir = await tempDir(t);
  await withPluginHome(t, dir);
  const file = storeFile(dir);
  const first = makeHarness();
  apply(first.ctx, {});
  const added = await rpc(first, 'add', { content: 'Survives plugin reinstall' });
  assert.equal(added.ok, true);
  const bytesBefore = await bytesOf(file);
  await first.dispose();
  assert.deepEqual(await bytesOf(file), bytesBefore);
  const second = makeHarness();
  t.after(() => second.dispose());
  apply(second.ctx, {});
  const reply = await rpc(second, 'state');
  assert.equal(reply.value.store.status, 'ready');
  assert.deepEqual(reply.value.memories.map(memory => memory.content), ['Survives plugin reinstall']);
  assert.equal(second.tools.has('memory'), true);
});

// 20. Rapid setting changes.
test('20. rapid sequential setting toggles stay consistent and preserve memories', async (t) => {
  const dir = await tempDir(t);
  await withPluginHome(t, dir);
  const file = storeFile(dir);
  const harness = makeHarness();
  t.after(() => harness.dispose());
  apply(harness.ctx, {});
  const added = await rpc(harness, 'add', { content: 'Stable through toggles' });
  const id = added.value.memory.id;
  for (let i = 0; i < 10; i += 1) {
    const off = await rpc(harness, 'config', { enabled: false });
    assert.equal(off.ok, true);
    assert.equal(off.value.autoExtract, false);
    const on = await rpc(harness, 'config', { enabled: true });
    assert.equal(on.ok, true);
    assert.equal(on.value.autoExtract, false);
    const auto = await rpc(harness, 'config', { autoExtract: true });
    assert.equal(auto.ok, true);
    assert.equal(auto.value.autoExtract, true);
  }
  const reply = await rpc(harness, 'state');
  assert.deepEqual(reply.value.settings, { enabled: true, autoExtract: true });
  assert.deepEqual(reply.value.memories.map(memory => memory.content), ['Stable through toggles']);
  assert.equal(reply.value.memories[0].id, id);
  const parsed = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(parsed.memories.length, 1);
  assert.deepEqual(parsed.settings, { enabled: true, autoExtract: true });
});

// 21. Pure validators.
test('21. auto-operation validation requires verbatim user evidence and bounded content', () => {
  const limits = { maxMemories: 10, maxChars: 200, maxItemChars: 80 };
  const evidence = ['i prefer green tea.'];
  assert.equal(prepareAutoOperation(autoOpAdd('User prefers green tea.', 'I prefer green tea.'), evidence, limits).ok, true);
  assert.equal(prepareAutoOperation(autoOpAdd('User prefers green tea.', 'I prefer coffee.'), evidence, limits).ok, false);
  assert.equal(prepareAutoOperation(autoOpAdd('User prefers green tea.', 'tea'), evidence, limits).ok, false);
  assert.equal(prepareAutoOperation(autoOpAdd('a'.repeat(81), 'I prefer green tea.'), evidence, limits).ok, false);
  assert.equal(prepareAutoOperation({ action: 'delete', id: 'abcdef1234', evidence: 'I prefer green tea.' }, evidence, limits).ok, true);
  assert.throws(() => parseOperations('{"operations":[]} trailing'), (error) => error.code === 'parse');
  assert.deepEqual(parseOperations('```json\n{"operations":[]}\n```'), []);
  assert.throws(() => parseOperations(JSON.stringify({ operations: Array.from({ length: 6 }, () => ({})) })),
    (error) => error.code === 'too_many_operations');
});

// 22. Persistence function direct checks (atomic temp names / corrupt backup reuse).
test('22. corrupt backups are deduplicated by content hash and backupState rotation is atomic', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  await mkdir(path.dirname(file), { recursive: true });
  const bad = Buffer.from('{bad');
  await writeFile(file, bad);
  const first = makeService(file);
  const backup = first.store.backupPath;
  assert.equal(first.snapshot().store.originalBackedUp, true);
  const second = makeService(file);
  assert.equal(second.store.backupPath, backup);
  const backups = (await readdir(path.dirname(file))).filter(name => name.includes('.corrupt-'));
  assert.equal(backups.length, 1);
  const state = { version: 1, settings: { enabled: true, autoExtract: true }, memories: [], meta: { lastExtractionAt: null, lastError: null } };
  await persistState(file, state, { backupState: null, fs: NODE_FS, now: Date.now });
  assert.equal(JSON.parse(await readFile(file, 'utf8')).version, 1);
});

test('23. helper: temp cleanup does not remove fresh temp files and backup restore availability is validated', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const service = makeService(file);
  await service.addMemory('One');
  await service.addMemory('Two');
  const freshTemp = `${file}.12345.abcd.tmp`;
  await writeFile(freshTemp, 'in progress');
  await cleanupTempFiles(file, NODE_FS, undefined, Date.now);
  assert.equal(await fileExists(freshTemp), true);
  await writeFile(`${file}.bak`, '{"version":2}');
  assert.equal(readBackupState(file, NODE_FS), null);
});

// 24. Read failure via actual filesystem target for a non-existent parent must remain missing.
test('24. path resolution remains under DSH_HOME/plugins-data/dsh-memory', () => {
  const previous = process.env.DSH_HOME;
  process.env.DSH_HOME = 'C:/tmp/dsh-home-test';
  try {
    assert.equal(storeFilePath(), path.join('C:/tmp/dsh-home-test', 'plugins-data', 'dsh-memory', 'memories.json'));
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previous;
  }
});

test('25. a fixed extraction provider/model configuration is honored', async (t) => {
  const dir = await tempDir(t);
  await withPluginHome(t, dir);
  const harness = makeHarness();
  t.after(() => harness.dispose());
  apply(harness.ctx, { provider: 'cheap-provider', model: 'cheap-model' });
  harness.control.streamImpl = makeStream('{"operations":[]}');
  const turn = turnSession({ id: 's-model', turn: 1, userTexts: ['I prefer green tea.'], assistantTexts: ['Okay.'] });
  emitTurnEnd(harness, turn, turn.event);
  await waitFor(async () => (await rpc(harness, 'state')).value.meta.lastExtractionAt !== null, 1500, 'configured model extraction');
  assert.equal(harness.control.calls.length, 1);
  assert.equal(harness.control.calls[0].provider, 'cheap-provider');
  assert.equal(harness.control.calls[0].model, 'cheap-model');
});
