// Real child-process worker used by the Stage A cross-process lock tests.
// It only touches the temporary store path passed on the command line. It
// never imports the formal plugin copy or reads real chat data.
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const modulePath = process.argv[2];
const storeFile = process.argv[3];
const mode = process.argv[4] ?? 'interactive';
if (!modulePath || !storeFile) {
  process.stderr.write('usage: store-worker.mjs <module> <storeFile> [mode]\n');
  process.exit(2);
}

const mod = await import(pathToFileURL(modulePath).href);
const {
  MemoryService, normalizeLimits, acquireStoreLock, lockFilePath,
} = mod.__test;

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

if (mode === 'hold-lock') {
  try {
    const release = await acquireStoreLock(storeFile, {
      lockFile: lockFilePath(storeFile),
      timeoutMs: 3000,
      retryMs: 10,
    });
    globalThis.__heldRelease = release;
    send({ locked: true });
  } catch (error) {
    send({ locked: false, error: { code: error?.code ?? 'lock_failed', message: error?.message ?? 'lock failed' } });
    process.exitCode = 1;
  }
  // Keep the process (and therefore the lock) alive until the parent kills it.
  setInterval(() => {}, 60_000);
} else {
  const service = new MemoryService(
    storeFile,
    normalizeLimits({ maxMemories: 300, maxChars: 60_000, maxItemChars: 2000 }),
    { info() {}, warn() {} },
    { lockTimeoutMs: 5000, lockRetryMs: 10 },
  );
  send({
    ready: true,
    store: service.snapshot().store.status,
    settings: service.snapshot().settings,
    preferences: service.snapshot().preferences,
    count: service.snapshot().memories.length,
  });

  if (mode === 'interactive') {
    const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line.trim()) continue;
      let command;
      try {
        command = JSON.parse(line);
      } catch {
        send({ rid: null, error: { code: 'bad_command', message: 'bad JSON command' } });
        continue;
      }
      const rid = command.rid ?? null;
      try {
        switch (command.op) {
          case 'add': {
            const result = await service.addMemory(command.content, { source: 'manual' });
            send({ rid, ok: true, result });
            break;
          }
          case 'addMany': {
            let added = 0;
            let duplicate = 0;
            for (let i = 0; i < command.count; i += 1) {
              const result = await service.addMemory(`${command.prefix}-${i}`, { source: 'manual' });
              if (result.status === 'added') added += 1;
              else if (result.status === 'duplicate') duplicate += 1;
            }
            send({ rid, ok: true, added, duplicate });
            break;
          }
          case 'config': {
            const result = await service.setSettings(command.patch);
            send({ rid, ok: true, settings: result });
            break;
          }
          case 'meta': {
            const result = await service.updateMeta(command.patch);
            send({ rid, ok: true, meta: result });
            break;
          }
          case 'snapshot': {
            const snapshot = service.snapshot();
            send({
              rid,
              ok: true,
              store: snapshot.store,
              settings: snapshot.settings,
              preferences: snapshot.preferences,
              meta: snapshot.meta,
              count: snapshot.memories.length,
              contents: snapshot.memories.map(memory => memory.content).sort(),
            });
            break;
          }
          case 'sync': {
            const snapshot = await service.syncFromDisk();
            send({
              rid,
              ok: true,
              store: snapshot.store,
              settings: snapshot.settings,
              preferences: snapshot.preferences,
              meta: snapshot.meta,
              count: snapshot.memories.length,
              contents: snapshot.memories.map(memory => memory.content).sort(),
            });
            break;
          }
          case 'close': {
            send({ rid, ok: true, closed: true });
            rl.close();
            process.exitCode = 0;
            break;
          }
          default:
            send({ rid, error: { code: 'bad_command', message: 'unknown command' } });
        }
      } catch (error) {
        send({
          rid,
          error: {
            code: error?.code ?? 'error',
            message: typeof error?.message === 'string' ? error.message : 'worker error',
          },
        });
      }
      if (command.op === 'close') break;
    }
  }
}
