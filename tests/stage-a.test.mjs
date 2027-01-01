// Stage A reliability tests. Everything here uses temporary directories and
// synthetic data only. Child processes are created solely by these tests and
// are terminated before their temporary directories are removed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const modulePath = path.resolve(import.meta.dirname, '..', 'index.js');
const workerPath = path.join(import.meta.dirname, 'helpers', 'store-worker.mjs');
const mod = await import(pathToFileURL(modulePath).href);
const {
  MemoryService, MemoryError, normalizeLimits, extractMemories, createExtractionManager,
  persistPreferences, readPreferencesFile, settingsEqual, stateFingerprint,
  MAX_EXTRACTION_QUEUE, NODE_FS,
} = mod.__test;

const FULL_LIMITS = Object.freeze({ maxMemories: 300, maxChars: 60000, maxItemChars: 2000 });
const SAFE_MODEL_FAILURE = 'The memory model request failed.';
const SAFE_AUTOMATIC_FAILURE = 'Automatic memory update failed.';
const SAFE_BACKUP_CREATE = 'The damaged memory file could not be backed up, so it was left untouched. Check disk space and file permissions and then try again.';
const SAFE_BACKUP_ROTATE = 'The latest memory was saved, but the previous backup could not be rotated. There may be no reliable previous backup.';
const SAFE_WRITE_FAILED = 'Could not save memories; the existing data was left unchanged. Check disk space and file permissions and then try again.';
const SAFE_PREFERENCES_WRITE_FAILED = 'Could not save memory preferences; the existing settings were left unchanged. Check disk space and file permissions and then try again.';
const SECRET = 'SYNTHETIC-SECRET-PROVIDER-TOKEN C:\\Users\\Synthetic\\private\\note.txt';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

async function tempDir(t, prefix = 'dsh-memory-stage-a-') {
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

function makeService(file, options = {}) {
  const { logger } = makeLogger();
  return new MemoryService(file, normalizeLimits(FULL_LIMITS), logger, {
    lockTimeoutMs: 3000, lockRetryMs: 10, ...options,
  });
}

function memoryState(settings, memories = [], meta = { lastExtractionAt: null, lastError: null }) {
  return { version: 1, settings, memories, meta };
}

function memory(id, content) {
  return { id, content, createdAt: 1, updatedAt: 1, source: 'manual' };
}

async function waitFor(predicate, timeoutMs = 3000, label = 'condition') {
  const started = Date.now();
  for (;;) {
    try {
      const value = await predicate();
      if (value) return value;
    } catch {
      // retry until timeout
    }
    if (Date.now() - started > timeoutMs) throw new Error(`Timed out waiting for ${label}`);
    await wait(10);
  }
}

function autoOpAdd(content, evidence) {
  return { action: 'add', content, evidence };
}

function turnSession({
  id = 'synthetic-session', turn = 1, userTexts = ['I prefer green tea.'], assistantTexts = ['Noted.'],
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

// ---------------------------------------------------------------------------
// 1. Independent preferences authority and recovery
// ---------------------------------------------------------------------------

test('A1. first installation keeps the existing defaults and creates preferences.json', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const service = makeService(file);
  const snapshot = service.snapshot();
  assert.equal(snapshot.store.status, 'ready');
  assert.deepEqual(snapshot.settings, { enabled: true, autoExtract: true });
  assert.equal(snapshot.preferences.status, 'ok');
  assert.equal(snapshot.preferences.source, 'defaults');
  assert.equal(existsSync(file), false, 'memories.json is still created only on the first write');
  const preferencesFile = path.join(path.dirname(file), 'preferences.json');
  const parsed = JSON.parse(readFileSync(preferencesFile, 'utf8'));
  assert.equal(parsed.version, 1);
  assert.deepEqual(parsed.settings, { enabled: true, autoExtract: true });
  assert.equal(typeof parsed.updatedAt, 'number');
});

test('A2. a valid 1.0.1 store migrates once and recovery keeps the current switches', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(memoryState(
    { enabled: true, autoExtract: false },
    [memory('aaaa111122', 'Synthetic current memory')],
  )));
  writeFileSync(`${file}.bak`, JSON.stringify(memoryState(
    { enabled: true, autoExtract: true },
    [memory('bbbb333344', 'Synthetic backup memory')],
    { lastExtractionAt: 7, lastError: 'Synthetic raw provider detail: SYNTHETIC-LEGACY-ERROR' },
  )));

  const service = makeService(file);
  assert.deepEqual(service.snapshot().settings, { enabled: true, autoExtract: false });
  assert.equal(service.snapshot().preferences.status, 'ok');
  assert.equal(service.snapshot().preferences.source, 'migrated');
  const preferencesFile = path.join(path.dirname(file), 'preferences.json');
  const migrated = JSON.parse(readFileSync(preferencesFile, 'utf8'));
  assert.equal(migrated.version, 1);
  assert.deepEqual(migrated.settings, { enabled: true, autoExtract: false });

  // Corrupt the main file. The older backup still says autoExtract=true.
  writeFileSync(file, '{"version":1, "settings":');
  await service.reload();
  assert.equal(service.snapshot().store.status, 'corrupt');
  assert.equal(service.snapshot().store.backupAvailable, true);
  assert.deepEqual(service.snapshot().preferences.mirrorError, null);

  const restored = await service.restoreBackup();
  assert.equal(restored.store.status, 'ready');
  assert.deepEqual(restored.settings, { enabled: true, autoExtract: false });
  assert.deepEqual(restored.memories.map(item => item.content), ['Synthetic backup memory']);
  assert.equal(restored.meta.lastError, SAFE_AUTOMATIC_FAILURE);
  assert.equal(restored.meta.lastExtractionAt, 7);
  assert.equal(readFileSync(file, 'utf8').includes('SYNTHETIC-LEGACY-ERROR'), false);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).settings.autoExtract, false);
  assert.deepEqual(JSON.parse(readFileSync(preferencesFile, 'utf8')).settings, { enabled: true, autoExtract: false });

  // Corrupt again and use "start over"; emptyState's historical true/true must
  // not leak into recovery.
  writeFileSync(file, '{"version":1, "memories":[');
  await service.reload();
  assert.equal(service.snapshot().store.status, 'corrupt');
  const reset = await service.resetCorrupt();
  assert.equal(reset.store.status, 'ready');
  assert.deepEqual(reset.memories, []);
  assert.deepEqual(reset.settings, { enabled: true, autoExtract: false });
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).settings, { enabled: true, autoExtract: false });
  assert.deepEqual(JSON.parse(readFileSync(preferencesFile, 'utf8')).settings, { enabled: true, autoExtract: false });
});

test('A3. damaged, unsupported, or unreadable preferences fail closed; an explicit toggle recovers', async (t) => {
  const variants = [
    ['invalid JSON', '{not json'],
    ['unsupported version', JSON.stringify({ version: 2, settings: { enabled: true, autoExtract: true }, updatedAt: 1 })],
    ['missing field', JSON.stringify({ version: 1, settings: { enabled: true }, updatedAt: 1 })],
    ['non-boolean field', JSON.stringify({ version: 1, settings: { enabled: true, autoExtract: 'yes' }, updatedAt: 1 })],
  ];
  for (const [name, raw] of variants) {
    const dir = await tempDir(t);
    const file = storeFile(dir);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(memoryState(
      { enabled: true, autoExtract: true },
      [memory('aaaa111122', 'Synthetic still here')],
    )));
    const preferencesFile = path.join(path.dirname(file), 'preferences.json');
    writeFileSync(preferencesFile, raw);
    const service = makeService(file);
    const snapshot = service.snapshot();
    assert.equal(snapshot.store.status, 'ready', name);
    assert.deepEqual(snapshot.settings, { enabled: false, autoExtract: false }, name);
    assert.equal(snapshot.preferences.status, 'invalid', name);
    assert.equal(service.isAutoLearningAllowed(), false, name);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).settings.autoExtract, true, `${name}: main file was not rewritten`);
    assert.equal(readFileSync(preferencesFile, 'utf8'), raw, name);

    // Even a zero-operation automatic result must not run while preferences
    // are untrustworthy.
    const skipped = await service.applyAutoOperations(
      [autoOpAdd('User prefers jazz.', 'I prefer jazz.')],
      service.captureExtractionBase(),
      { userTexts: ['I prefer jazz.'] },
    );
    assert.equal(skipped.status, 'skipped', name);
    assert.equal(skipped.reason, 'disabled', name);

    // The user can explicitly restore the switches; this overwrites only the
    // invalid preferences authority and its compatibility mirror.
    const enabled = await service.setSettings({ enabled: true, autoExtract: true });
    assert.deepEqual(enabled, { enabled: true, autoExtract: true }, name);
    const after = service.snapshot();
    assert.equal(after.preferences.status, 'ok', name);
    assert.equal(after.preferences.mirrorError, null, name);
    assert.equal(service.isAutoLearningAllowed(), true, name);
    const rewritten = JSON.parse(readFileSync(preferencesFile, 'utf8'));
    assert.equal(rewritten.version, 1, name);
    assert.deepEqual(rewritten.settings, { enabled: true, autoExtract: true }, name);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).settings.autoExtract, true, name);
  }

  // A read error must also fail closed and must not create a replacement file.
  const dir = await tempDir(t);
  const file = storeFile(dir);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(memoryState({ enabled: true, autoExtract: true })));
  const preferencesFile = path.join(path.dirname(file), 'preferences.json');
  const fsOverride = {
    ...NODE_FS,
    readFileSync(target, ...rest) {
      if (String(target) === preferencesFile) {
        const error = new Error(SECRET);
        error.code = 'EACCES';
        throw error;
      }
      return NODE_FS.readFileSync(target, ...rest);
    },
  };
  const service = makeService(file, { fs: fsOverride });
  assert.equal(service.snapshot().store.status, 'ready');
  assert.deepEqual(service.snapshot().settings, { enabled: false, autoExtract: false });
  assert.equal(service.snapshot().preferences.status, 'read-error');
  assert.equal(existsSync(preferencesFile), false);
});

test('A4. corrupt main file with no preferences fails closed and does not invent consent', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  mkdirSync(path.dirname(file), { recursive: true });
  const corrupt = Buffer.from('{"version":1, "memories": [');
  writeFileSync(file, corrupt);
  const preferencesFile = path.join(path.dirname(file), 'preferences.json');
  const service = makeService(file);
  assert.equal(service.snapshot().store.status, 'corrupt');
  assert.equal(service.snapshot().store.originalBackedUp, true);
  assert.equal(service.snapshot().store.backupAvailable, false);
  assert.equal(service.snapshot().preferences.status, 'missing');
  assert.deepEqual(service.snapshot().settings, { enabled: false, autoExtract: false });
  assert.equal(existsSync(preferencesFile), false);
  assert.deepEqual(await readFile(file), corrupt);
  assert.equal(service.isAutoLearningAllowed(), false);

  const reset = await service.resetCorrupt();
  assert.equal(reset.store.status, 'ready');
  assert.deepEqual(reset.settings, { enabled: false, autoExtract: false });
  assert.equal(existsSync(preferencesFile), false);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).settings.autoExtract, false);

  const enabled = await service.setSettings({ enabled: true, autoExtract: true });
  assert.deepEqual(enabled, { enabled: true, autoExtract: true });
  assert.equal(existsSync(preferencesFile), true);
  assert.deepEqual(JSON.parse(readFileSync(preferencesFile, 'utf8')).settings, { enabled: true, autoExtract: true });
  assert.equal(service.isAutoLearningAllowed(), true);
});

test('A5. preferences win over a lagging main-file mirror, and a later successful write clears the warning', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(memoryState({ enabled: true, autoExtract: true })));
  const preferencesFile = path.join(path.dirname(file), 'preferences.json');
  writeFileSync(preferencesFile, JSON.stringify({
    version: 1, settings: { enabled: true, autoExtract: false }, updatedAt: 1,
  }));
  const service = makeService(file);
  assert.deepEqual(service.snapshot().settings, { enabled: true, autoExtract: false });
  assert.equal(service.snapshot().preferences.status, 'ok');
  assert.match(service.snapshot().preferences.mirrorError, /mirror could not be updated/i);

  const added = await service.addMemory('Synthetic compatibility write');
  assert.equal(added.status, 'added');
  assert.equal(service.snapshot().preferences.mirrorError, null);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).settings.autoExtract, false);
  assert.equal(JSON.parse(readFileSync(preferencesFile, 'utf8')).settings.autoExtract, false);
});

test('A6. a failed preferences write keeps the old switches and generation; a failed mirror never rolls back saved preferences', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const { logger: setupLogger } = makeLogger();
  const setup = new MemoryService(file, normalizeLimits(FULL_LIMITS), setupLogger, { lockTimeoutMs: 3000, lockRetryMs: 10 });
  await setup.addMemory('Synthetic baseline');
  const preferencesFile = path.join(path.dirname(file), 'preferences.json');
  const prefsBefore = readFileSync(preferencesFile);
  const mainBefore = readFileSync(file);

  // Fail every rename that targets preferences.json.
  const preferencesWriteFailingFs = {
    ...NODE_FS,
    async rename(from, to) {
      if (String(to) === preferencesFile) {
        const error = new Error(SECRET);
        error.code = 'EIO';
        throw error;
      }
      return NODE_FS.rename(from, to);
    },
  };
  const { logger, warnings } = makeLogger();
  const blocked = new MemoryService(file, normalizeLimits(FULL_LIMITS), logger, {
    fs: preferencesWriteFailingFs, lockTimeoutMs: 3000, lockRetryMs: 10,
  });
  const epochBefore = blocked.learningEpoch;
  await assert.rejects(
    blocked.setSettings({ enabled: false }),
    (error) => error.code === 'preferences_write_failed'
      && error.message === SAFE_PREFERENCES_WRITE_FAILED
      && !error.message.includes(SECRET),
  );
  assert.deepEqual(blocked.snapshot().settings, { enabled: true, autoExtract: true });
  assert.equal(blocked.learningEpoch, epochBefore);
  assert.equal(blocked.isAutoLearningAllowed(epochBefore), true);
  assert.deepEqual(readFileSync(preferencesFile), prefsBefore);
  assert.deepEqual(readFileSync(file), mainBefore);
  assert.equal(warnings.some(line => line.includes(SECRET)), false);

  // Fail every rename that targets memories.json while allowing the
  // preferences write itself to succeed.
  const mirrorWriteFailingFs = {
    ...NODE_FS,
    async rename(from, to) {
      if (String(to) === file) {
        const error = new Error(SECRET);
        error.code = 'EIO';
        throw error;
      }
      return NODE_FS.rename(from, to);
    },
  };
  const mirrorLogger = makeLogger();
  const mirrorFailing = new MemoryService(file, normalizeLimits(FULL_LIMITS), mirrorLogger.logger, {
    fs: mirrorWriteFailingFs, lockTimeoutMs: 3000, lockRetryMs: 10,
  });
  const epochBeforeDisable = mirrorFailing.learningEpoch;
  const resolved = await mirrorFailing.setSettings({ autoExtract: false });
  assert.deepEqual(resolved, { enabled: true, autoExtract: false });
  const failedMirror = mirrorFailing.snapshot();
  assert.deepEqual(failedMirror.settings, { enabled: true, autoExtract: false });
  assert.equal(failedMirror.preferences.status, 'ok');
  assert.match(failedMirror.preferences.mirrorError, /mirror could not be updated/i);
  assert.equal(JSON.parse(readFileSync(preferencesFile, 'utf8')).settings.autoExtract, false);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).settings.autoExtract, true);
  assert.equal(mirrorFailing.isAutoLearningAllowed(epochBeforeDisable), false);
  assert.equal(mirrorFailing.learningEpoch, epochBeforeDisable + 1);
  assert.equal(mirrorLogger.warnings.some(line => line.includes(SECRET)), false);

  // A fresh process trusts the preference file, reports the stale mirror and
  // repairs it on the next ordinary write.
  const fresh = makeService(file);
  assert.deepEqual(fresh.snapshot().settings, { enabled: true, autoExtract: false });
  assert.match(fresh.snapshot().preferences.mirrorError, /mirror could not be updated/i);
  await fresh.addMemory('Synthetic mirror repair');
  assert.equal(fresh.snapshot().preferences.mirrorError, null);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).settings.autoExtract, false);
});

// ---------------------------------------------------------------------------
// 2. Errors, backup honesty, and RPC sanitization
// ---------------------------------------------------------------------------

test('A7. backup rotation failure is reported safely and is cleared by the next successful rotation', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  let backupFailuresRemaining = 5;
  const fsWithBackupFailures = {
    ...NODE_FS,
    async rename(from, to) {
      if (String(to).endsWith('.bak') && backupFailuresRemaining > 0) {
        backupFailuresRemaining -= 1;
        const error = new Error(SECRET);
        error.code = 'EBUSY';
        throw error;
      }
      return NODE_FS.rename(from, to);
    },
  };
  const { logger, warnings } = makeLogger();
  const service = new MemoryService(file, normalizeLimits(FULL_LIMITS), logger, {
    fs: fsWithBackupFailures, lockTimeoutMs: 3000, lockRetryMs: 10,
  });
  await service.addMemory('Synthetic first');
  assert.equal(service.snapshot().store.backupError, null);
  await service.addMemory('Synthetic second');
  assert.equal(service.snapshot().store.backupError, SAFE_BACKUP_ROTATE);
  assert.equal(service.snapshot().store.backupError.includes(SECRET), false);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).memories.length, 2);
  assert.equal(existsSync(`${file}.bak`), false);
  assert.equal(warnings.some(line => line.includes(SECRET)), false);

  // A later failed operation must not silently erase the still-relevant
  // backup warning before a successful rotation proves otherwise.
  await assert.rejects(service.deleteMemory('deadbeef'), (error) => error.code === 'not_found');
  assert.equal(service.snapshot().store.backupError, SAFE_BACKUP_ROTATE);

  await service.addMemory('Synthetic third');
  assert.equal(service.snapshot().store.backupError, null);
  assert.equal(existsSync(`${file}.bak`), true);
  assert.equal(JSON.parse(readFileSync(`${file}.bak`, 'utf8')).memories.length, 2);
});

test('A8. corrupt-backup failures keep the original and never expose raw filesystem details', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  mkdirSync(path.dirname(file), { recursive: true });
  const corrupt = Buffer.from('{"version":1, "memories": [');
  writeFileSync(file, corrupt);
  writeFileSync(`${file}.bak`, JSON.stringify(memoryState(
    { enabled: true, autoExtract: true },
    [memory('aaaa111122', 'Synthetic valid backup')],
  )));
  const failingFs = {
    ...NODE_FS,
    copyFileSync() {
      const error = new Error(SECRET);
      error.code = 'EACCES';
      throw error;
    },
  };
  const { logger, warnings } = makeLogger();
  const service = new MemoryService(file, normalizeLimits(FULL_LIMITS), logger, {
    fs: failingFs, lockTimeoutMs: 3000, lockRetryMs: 10,
  });
  const snapshot = service.snapshot();
  assert.equal(snapshot.store.status, 'corrupt');
  assert.equal(snapshot.store.originalBackedUp, false);
  assert.equal(snapshot.store.backupAvailable, true);
  assert.equal(snapshot.store.backupError, SAFE_BACKUP_CREATE);
  assert.equal(snapshot.store.backupError.includes(SECRET), false);
  assert.deepEqual(await readFile(file), corrupt);
  assert.equal(warnings.some(line => line.includes(SECRET)), false);

  await assert.rejects(service.resetCorrupt(), (error) => (
    error.code === 'backup_failed' && error.message === SAFE_BACKUP_CREATE && !error.message.includes(SECRET)
  ));
  await assert.rejects(service.restoreBackup(), (error) => (
    error.code === 'backup_failed' && error.message === SAFE_BACKUP_CREATE && !error.message.includes(SECRET)
  ));
  assert.deepEqual(await readFile(file), corrupt);
  assert.equal(existsSync(path.join(path.dirname(file), 'preferences.json')), false);
});

test('A9. write failures and RPC errors use fixed safe messages', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const fsWithWriteFailure = {
    ...NODE_FS,
    async rename(from, to) {
      if (String(to) === file) {
        const error = new Error(SECRET);
        error.code = 'EIO';
        throw error;
      }
      return NODE_FS.rename(from, to);
    },
  };
  const writeService = new MemoryService(file, normalizeLimits(FULL_LIMITS), makeLogger().logger, {
    fs: fsWithWriteFailure, lockTimeoutMs: 3000, lockRetryMs: 10,
  });
  await assert.rejects(writeService.addMemory('Synthetic blocked'), (error) => (
    error.code === 'write_failed' && error.message === SAFE_WRITE_FAILED && !error.message.includes(SECRET)
  ));
  assert.deepEqual(writeService.snapshot().memories, []);
  assert.equal(existsSync(file), false);

  // RPC error mapping: a non-MemoryError from a service must not leak its
  // message to the browser.
  const routes = [];
  const ctx = {
    inject(services, callback) {
      assert.deepEqual(services, ['connection']);
      callback({
        connection: {
          fetch: {
            register(route) { routes.push(route); return async () => {}; },
          },
        },
        effect(fn) { fn(); },
      });
      return { dispose() {} };
    },
  };
  const { registerRpc } = mod.__test;
  assert.equal(typeof registerRpc, 'function');
  registerRpc(ctx, {
    async addMemory() { throw new Error(SECRET); },
  });
  assert.equal(routes.length, 1);
  const response = await routes[0].fetch(new Request('http://local/api/dsh-memory', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'client-request', rpcId: 'r1', method: 'dsh-memory',
      payload: { method: 'add', payload: { content: 'x' } },
    }),
  }));
  const body = await response.json();
  assert.equal(body.result.ok, false);
  assert.equal(body.result.error.code, 'internal');
  assert.equal(body.result.error.message.includes(SECRET), false);
  assert.equal(body.result.error.message, 'The memory operation failed inside DSH. Check the logs and try again.');
});

// ---------------------------------------------------------------------------
// 3. In-flight and queued automatic extraction invalidation
// ---------------------------------------------------------------------------

async function assertStaleInFlight(t, {
  initial, manualAction, operations, userText, expectedContents,
}) {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const service = makeService(file);
  let memoryId = null;
  if (initial) {
    const added = await service.addMemory(initial);
    memoryId = added.memory.id;
  }
  const gate = deferred();
  const started = deferred();
  const llm = {
    async *stream() {
      started.resolve();
      await gate.promise;
      yield { type: 'text-delta', index: 0, text: JSON.stringify({ operations }) };
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
  };
  const ctx = {
    get(name) { return name === 'llm' ? llm : undefined; },
    logger: { info() {}, warn() {} },
  };
  const epoch = service.learningEpoch;
  const pending = extractMemories(ctx, service, {
    sessionId: 'synthetic-session',
    messages: [{ role: 'user', text: userText }],
    route: { provider: 'test-provider', model: 'test-model' },
  }, new AbortController().signal, epoch);
  void pending.catch(() => {});
  await started.promise;
  await manualAction(service, memoryId);
  gate.resolve();
  const result = await pending;
  assert.equal(result.status, 'skipped');
  assert.equal(result.reason, 'stale');
  assert.equal(result.applied, 0);
  assert.equal(service.snapshot().runtime.extracting, false);
  const contents = service.snapshot().memories.map(item => item.content).sort();
  assert.deepEqual(contents, [...expectedContents].sort());
}

test('A10. manual add, update, delete, and clear all invalidate an in-flight automatic operation, including old add proposals', async (t) => {
  await assertStaleInFlight(t, {
    initial: 'User lives in Shanghai.',
    manualAction: async (service, id) => { await service.updateMemory(id, 'User lives in Beijing.'); },
    operations: [autoOpAdd('User lives in Shanghai.', 'I live in Shanghai.')],
    userText: 'I live in Shanghai.',
    expectedContents: ['User lives in Beijing.'],
  });
  await assertStaleInFlight(t, {
    initial: null,
    manualAction: async (service) => { await service.addMemory('User uses Neovim.'); },
    operations: [autoOpAdd('User prefers green tea.', 'I prefer green tea.')],
    userText: 'I prefer green tea.',
    expectedContents: ['User uses Neovim.'],
  });
  await assertStaleInFlight(t, {
    initial: 'User lives in Shanghai.',
    manualAction: async (service, id) => { await service.deleteMemory(id); },
    operations: [autoOpAdd('User lives in Shanghai.', 'I live in Shanghai.')],
    userText: 'I live in Shanghai.',
    expectedContents: [],
  });
  await assertStaleInFlight(t, {
    initial: 'User lives in Shanghai.',
    manualAction: async (service) => { await service.clearMemories(); },
    operations: [autoOpAdd('User lives in Beijing.', 'I live in Beijing.')],
    userText: 'I live in Beijing.',
    expectedContents: [],
  });

  // Clearing an already empty store is still an explicit user action and must
  // invalidate a previously captured base.
  const dir = await tempDir(t);
  const service = makeService(storeFile(dir));
  const base = service.captureExtractionBase();
  const epochBefore = base.epoch;
  const cleared = await service.clearMemories();
  assert.equal(cleared.removed, 0);
  assert.equal(service.learningEpoch, epochBefore + 1);
  const result = await service.applyAutoOperations(
    [autoOpAdd('User prefers jazz.', 'I prefer jazz.')],
    base,
    { userTexts: ['I prefer jazz.'] },
  );
  assert.equal(result.status, 'skipped');
  assert.equal(result.reason, 'stale');
  assert.deepEqual(service.snapshot().memories, []);
});

// ---------------------------------------------------------------------------
// 4. Queue capacity, deduplication, and cancellation
// ---------------------------------------------------------------------------

function makeManagerHarness(service, streamImpl) {
  const listeners = new Map();
  const disposers = [];
  const warnings = [];
  const calls = [];
  let currentStream = streamImpl;
  const llm = {
    stream(options) {
      calls.push(options);
      return currentStream(options);
    },
  };
  const ctx = {
    logger: { info() {}, warn(message) { warnings.push(String(message)); } },
    effect(fn) {
      const dispose = fn();
      disposers.push(typeof dispose === 'function' ? dispose : () => {});
      return () => {};
    },
    on(name, listener) {
      listeners.set(name, listener);
      return () => { if (listeners.get(name) === listener) listeners.delete(name); };
    },
    get(name) {
      if (name === 'llm') return llm;
      if (name === 'agentDefaultModel') {
        return { currentSelection: () => ({ provider: 'test-provider', model: 'test-model' }) };
      }
      return undefined;
    },
  };
  createExtractionManager(ctx, service, normalizeLimits(FULL_LIMITS));
  return {
    calls,
    warnings,
    emit(session, event) {
      const listener = listeners.get('session/event');
      if (listener) listener(session, event);
    },
    setStream(next) { currentStream = next; },
    dispose() {
      for (const dispose of disposers.reverse()) {
        try { dispose(); } catch {}
      }
    },
  };
}

test('A11. a full queue does not mark the rejected turn as seen; a later redelivery is accepted', { timeout: 30000 }, async (t) => {
  const dir = await tempDir(t);
  const service = makeService(storeFile(dir));
  const gate = deferred();
  let first = true;
  const harness = makeManagerHarness(service, async function* () {
    if (first) {
      first = false;
      await gate.promise;
    }
    yield { type: 'text-delta', index: 0, text: '{"operations":[]}' };
    yield { type: 'finish', reason: { kind: 'stop' } };
  });
  t.after(() => harness.dispose());

  const rejectedTurn = turnSession({
    id: 'queue-session', turn: MAX_EXTRACTION_QUEUE + 2,
    userTexts: ['I prefer the rejected synthetic turn.'], assistantTexts: ['Noted.'],
  });
  const total = MAX_EXTRACTION_QUEUE + 2; // first running + 16 queued + 1 rejected
  for (let turnNumber = 1; turnNumber <= total; turnNumber += 1) {
    if (turnNumber === total) {
      harness.emit(rejectedTurn.session, rejectedTurn.event);
    } else {
      const turn = turnSession({
        id: 'queue-session', turn: turnNumber,
        userTexts: [`I prefer synthetic turn ${turnNumber}.`], assistantTexts: ['Noted.'],
      });
      harness.emit(turn.session, turn.event);
    }
  }
  await waitFor(() => harness.calls.length === 1, 2000, 'first call to start');
  assert.equal(service.runtime.extracting, true);
  assert.equal(service.runtime.pending, MAX_EXTRACTION_QUEUE + 1);

  gate.resolve();
  await waitFor(
    () => harness.calls.length === MAX_EXTRACTION_QUEUE + 1
      && service.runtime.extracting === false && service.runtime.pending === 0,
    15000,
    'queued turns to drain',
  );

  // The turn rejected while the queue was full was never marked seen.
  harness.emit(rejectedTurn.session, rejectedTurn.event);
  await waitFor(
    () => harness.calls.length === MAX_EXTRACTION_QUEUE + 2
      && service.runtime.extracting === false && service.runtime.pending === 0,
    15000,
    'redelivered turn to run',
  );

  // A duplicate of an already accepted turn is still de-duplicated.
  const duplicate = turnSession({
    id: 'queue-session', turn: 1,
    userTexts: ['I prefer synthetic turn 1.'], assistantTexts: ['Noted.'],
  });
  harness.emit(duplicate.session, duplicate.event);
  await wait(60);
  assert.equal(harness.calls.length, MAX_EXTRACTION_QUEUE + 2);
});

test('A12. a manual write cancels the in-flight extraction and clears queued turns', { timeout: 30000 }, async (t) => {
  const dir = await tempDir(t);
  const service = makeService(storeFile(dir));
  await service.addMemory('Synthetic baseline');
  const gate = deferred();
  let first = true;
  const harness = makeManagerHarness(service, async function* (options) {
    if (first) {
      first = false;
      await new Promise((resolve, reject) => {
        const aborted = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        if (options.signal?.aborted) {
          aborted();
          return;
        }
        options.signal?.addEventListener('abort', aborted, { once: true });
        gate.promise.then(resolve, reject);
      });
    }
    yield {
      type: 'text-delta', index: 0,
      text: JSON.stringify({ operations: [autoOpAdd('User prefers green tea.', 'I prefer green tea.')] }),
    };
    yield { type: 'finish', reason: { kind: 'stop' } };
  });
  t.after(() => harness.dispose());

  const firstTurn = turnSession({
    id: 'cancel-session', turn: 1, userTexts: ['I prefer green tea.'], assistantTexts: ['Noted.'],
  });
  const secondTurn = turnSession({
    id: 'cancel-session', turn: 2, userTexts: ['I prefer oolong tea.'], assistantTexts: ['Noted.'],
  });
  harness.emit(firstTurn.session, firstTurn.event);
  harness.emit(secondTurn.session, secondTurn.event);
  await waitFor(
    () => harness.calls.length === 1 && service.runtime.extracting === true && service.runtime.pending === 2,
    2000,
    'first extraction to block',
  );

  const manualEpoch = service.learningEpoch;
  await service.addMemory('User uses Neovim.');
  assert.equal(service.learningEpoch, manualEpoch + 1);
  await waitFor(
    () => service.runtime.extracting === false && service.runtime.pending === 0,
    5000,
    'cancelled extraction to settle',
  );
  gate.resolve();
  await wait(60);

  assert.equal(harness.calls.length, 1, 'the queued second turn must never call the model');
  const contents = service.snapshot().memories.map(item => item.content).sort();
  assert.deepEqual(contents, ['Synthetic baseline', 'User uses Neovim.']);
  assert.equal(service.snapshot().meta.lastError, null);
  assert.equal(harness.warnings.some(line => line.includes(SECRET)), false);
});

test('A13. provider errors are persisted only as a fixed safe message', async (t) => {
  const dir = await tempDir(t);
  const file = storeFile(dir);
  const service = makeService(file);
  const harness = makeManagerHarness(service, async function* () {
    throw new Error(SECRET);
  });
  t.after(() => harness.dispose());
  const turn = turnSession({
    id: 'error-session', turn: 1, userTexts: ['I prefer classical music.'], assistantTexts: ['Okay.'],
  });
  harness.emit(turn.session, turn.event);
  await waitFor(() => service.snapshot().meta.lastError !== null, 3000, 'provider failure metadata');
  assert.equal(service.snapshot().meta.lastError, SAFE_MODEL_FAILURE);
  assert.equal(service.snapshot().meta.lastError.includes(SECRET), false);
  assert.equal(harness.warnings.some(line => line.includes(SECRET)), false);
  assert.equal(readFileSync(file, 'utf8').includes('SYNTHETIC-SECRET-PROVIDER-TOKEN'), false);

  // Unknown legacy free text is also reduced to a known-safe message.
  const validator = mod.__test.sanitizeExtractionFailure;
  assert.equal(validator(new Error(SECRET)), SAFE_AUTOMATIC_FAILURE);
  assert.equal(validator(SECRET), SAFE_AUTOMATIC_FAILURE);
  assert.equal(validator(new MemoryError('model', SECRET)), SAFE_MODEL_FAILURE);
  assert.equal(validator(new MemoryError('parse', SECRET)), SAFE_AUTOMATIC_FAILURE);
  assert.equal(validator(new MemoryError('parse', 'The memory model did not return valid JSON.')),
    'The memory model did not return valid JSON.');
});

// ---------------------------------------------------------------------------
// 5. Real cross-process lock behavior (small synthetic child workers)
// ---------------------------------------------------------------------------

function startWorkerProcess(file, mode) {
  const child = spawn(process.execPath, [workerPath, modulePath, file, mode], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const pending = new Map();
  let nextRid = 1;
  const ready = deferred();
  let exited = false;
  const exitPromise = new Promise((resolve) => {
    child.once('exit', (code, signal) => {
      exited = true;
      for (const [, entry] of pending) {
        entry.reject(Object.assign(new Error(`worker exited (${code ?? signal}): ${stderr}`), { code: 'worker_exited' }));
      }
      pending.clear();
      ready.reject(new Error(`worker exited before ready (${code ?? signal}): ${stderr}`));
      resolve({ code, signal });
    });
  });
  const handleLine = (line) => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (mode === 'hold-lock') {
      if (message.locked === true) ready.resolve(message);
      else if (message.error) ready.reject(Object.assign(new Error(message.error.message), { code: message.error.code }));
      return;
    }
    if (message.ready === true) {
      ready.resolve(message);
      return;
    }
    if (message.rid !== undefined && message.rid !== null && pending.has(message.rid)) {
      const entry = pending.get(message.rid);
      pending.delete(message.rid);
      if (message.error) {
        entry.reject(Object.assign(new Error(message.error.message), { code: message.error.code }));
      } else {
        entry.resolve(message);
      }
    }
  };
  lines.on('line', handleLine);
  exitPromise.catch(() => {});
  return {
    child,
    exitPromise,
    get stderr() { return stderr; },
    ready: ready.promise,
    send(command) {
      if (exited) return Promise.reject(new Error('worker already exited'));
      const rid = nextRid;
      nextRid += 1;
      return new Promise((resolve, reject) => {
        pending.set(rid, { resolve, reject });
        child.stdin.write(`${JSON.stringify({ rid, ...command })}\n`);
      });
    },
    async kill() {
      if (exited) return exitPromise;
      try { child.kill(); } catch {}
      await exitPromise;
      return undefined;
    },
  };
}

test('A14. two real processes appending concurrently lose no memories', { timeout: 60000 }, async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-memory-stage-a-'));
  const file = storeFile(dir);
  const workers = [];
  try {
    const seed = makeService(file);
    await seed.addMemory('Synthetic seed');
    const a = startWorkerProcess(file, 'interactive');
    const b = startWorkerProcess(file, 'interactive');
    workers.push(a, b);
    const [readyA, readyB] = await Promise.all([a.ready, b.ready]);
    assert.equal(readyA.store, 'ready');
    assert.equal(readyB.store, 'ready');
    const [resultA, resultB] = await Promise.all([
      a.send({ op: 'addMany', prefix: 'process-A', count: 8 }),
      b.send({ op: 'addMany', prefix: 'process-B', count: 8 }),
    ]);
    assert.equal(resultA.added, 8);
    assert.equal(resultB.added, 8);
    const snapshotA = await a.send({ op: 'sync' });
    const snapshotB = await b.send({ op: 'sync' });
    assert.equal(snapshotA.count, 17);
    assert.equal(snapshotB.count, 17);
    assert.equal(new Set(snapshotA.contents).size, 17);
    assert.equal(snapshotA.contents.filter(text => text.startsWith('process-A-')).length, 8);
    assert.equal(snapshotA.contents.filter(text => text.startsWith('process-B-')).length, 8);
    const onDisk = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(onDisk.memories.length, 17);
    assert.equal(onDisk.settings.autoExtract, true);
  } finally {
    for (const worker of workers) await worker.kill().catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
});

test('A15. a process holding an old snapshot re-reads inside the lock and does not overwrite the other process', { timeout: 60000 }, async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-memory-stage-a-'));
  const file = storeFile(dir);
  const workers = [];
  try {
    const seed = makeService(file);
    await seed.addMemory('Synthetic seed');
    const a = startWorkerProcess(file, 'interactive');
    const b = startWorkerProcess(file, 'interactive');
    workers.push(a, b);
    await Promise.all([a.ready, b.ready]);
    // Both workers constructed their service before either write.
    const addedA = await a.send({ op: 'add', content: 'Synthetic from A' });
    assert.equal(addedA.result.status, 'added');
    const addedB = await b.send({ op: 'add', content: 'Synthetic from B' });
    assert.equal(addedB.result.status, 'added');
    const snapshotB = await b.send({ op: 'snapshot' });
    assert.deepEqual(snapshotB.contents, ['Synthetic from A', 'Synthetic from B', 'Synthetic seed']);
    const onDisk = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(onDisk.memories.length, 3);
  } finally {
    for (const worker of workers) await worker.kill().catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
});

test('A16. a held process lock yields store_busy without writing; killing the holder releases the lock', { timeout: 60000 }, async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-memory-stage-a-'));
  const file = storeFile(dir);
  let holder = null;
  try {
    const seed = makeService(file);
    await seed.addMemory('Synthetic seed');
    const bytesBefore = readFileSync(file);
    const busyService = makeService(file, { lockTimeoutMs: 250, lockRetryMs: 10 });
    holder = startWorkerProcess(file, 'hold-lock');
    await holder.ready;
    const started = Date.now();
    await assert.rejects(
      busyService.addMemory('Synthetic blocked by holder'),
      (error) => error.code === 'store_busy' && !error.message.includes(SECRET),
    );
    const elapsed = Date.now() - started;
    assert.ok(elapsed >= 150, `expected the lock wait to elapse, got ${elapsed}ms`);
    assert.deepEqual(readFileSync(file), bytesBefore);
    assert.deepEqual(busyService.snapshot().memories.map(item => item.content), ['Synthetic seed']);

    // Killing only our own synthetic worker releases the OS named-pipe lock.
    await holder.kill();
    holder = null;
    const afterRelease = makeService(file, { lockTimeoutMs: 3000, lockRetryMs: 10 });
    const added = await afterRelease.addMemory('Synthetic after release');
    assert.equal(added.status, 'added');
    const onDisk = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(onDisk.memories.map(item => item.content).sort(), [
      'Synthetic after release', 'Synthetic seed',
    ]);
  } finally {
    if (holder) await holder.kill().catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
});

test('A17. metadata written by one process is refreshed and preserved by another process', { timeout: 60000 }, async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-memory-stage-a-'));
  const file = storeFile(dir);
  const workers = [];
  try {
    const seed = makeService(file);
    await seed.addMemory('Synthetic seed');
    const a = startWorkerProcess(file, 'interactive');
    const b = startWorkerProcess(file, 'interactive');
    workers.push(a, b);
    await Promise.all([a.ready, b.ready]);
    const written = await a.send({ op: 'meta', patch: { lastExtractionAt: 123456789 } });
    assert.equal(written.meta.lastExtractionAt, 123456789);
    const added = await b.send({ op: 'add', content: 'Synthetic after metadata' });
    assert.equal(added.result.status, 'added');
    const onDisk = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(onDisk.memories.length, 2);
    assert.equal(onDisk.meta.lastExtractionAt, 123456789);
    const synced = await a.send({ op: 'sync' });
    assert.equal(synced.meta.lastExtractionAt, 123456789);
    assert.deepEqual(synced.contents, ['Synthetic after metadata', 'Synthetic seed']);
  } finally {
    for (const worker of workers) await worker.kill().catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 6. Small helper-level checks that support the integration tests above
// ---------------------------------------------------------------------------

test('A18. preference serialization and strict reading round-trip only valid files', async (t) => {
  const dir = await tempDir(t);
  const file = path.join(dir, 'preferences.json');
  assert.equal(settingsEqual({ enabled: true, autoExtract: false }, { enabled: true, autoExtract: false }), true);
  assert.equal(settingsEqual({ enabled: true, autoExtract: false }, { enabled: true, autoExtract: true }), false);
  await persistPreferences(file, { enabled: true, autoExtract: false }, { fs: NODE_FS, now: () => 123 });
  const read = readPreferencesFile(file, NODE_FS);
  assert.equal(read.kind, 'ok');
  assert.deepEqual(read.settings, { enabled: true, autoExtract: false });
  assert.equal(readPreferencesFile(path.join(dir, 'missing.json'), NODE_FS).kind, 'missing');
  assert.equal(typeof stateFingerprint({ settings: { enabled: false, autoExtract: false }, memories: [] }), 'string');
});
