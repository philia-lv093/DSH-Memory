// Static consistency checks for the memory bundle, adapted from the 1.0.1
// suite for the isolated Stage A copy. These complement the Host behavior
// tests and do not claim browser/DOM integration coverage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = name => readFileSync(path.join(root, name), 'utf8');
const pkg = JSON.parse(read('package.json'));
const client = read('client.js');
const host = read('index.js');
const localeZh = JSON.parse(read('locale/zh.json'));
const localeEn = JSON.parse(read('locale/en.json'));

function dictionaries() {
  const match = client.match(/const DICTIONARIES = (\{[\s\S]*?\n    \});\n\n    const CSS/);
  assert.ok(match, 'client dictionary block exists');
  return Function(`return (${match[1]})`)();
}

test('manifest: version, DSH compatibility, exports, and publish files', () => {
  assert.equal(pkg.name, '@local/dsh-memory');
  assert.equal(pkg.version, '1.1.0-alpha.2');
  assert.equal(pkg.engines.dsh, '^0.4.0-rc.2');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.optionalDependencies, undefined);
  assert.equal(pkg.peerDependencies, undefined);
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
  assert.deepEqual(pkg.dsh.client.inject, [
    '@deepseek-ai/dsh-client-locale',
    '@deepseek-ai/dsh-client-connection',
    '@deepseek-ai/dsh-client-ui-settings',
    '@deepseek-ai/dsh-client-ui-settings-general',
  ]);
  for (const entry of ['index.js', 'client.js', 'cordis.patch.yml', 'README.md', 'CHANGELOG.md', 'TEST-REPORT.md', 'icon.svg']) {
    assert.ok(existsSync(path.join(root, entry)), `missing ${entry}`);
    assert.ok(pkg.files.includes(entry), `${entry} missing from files`);
  }
  assert.ok(existsSync(path.join(root, 'locale/en.json')));
  assert.ok(existsSync(path.join(root, 'locale/zh.json')));
  for (const name of ['engines', 'dsh', 'exports', 'files']) assert.ok(pkg[name]);
  assert.ok(pkg.exports['./locale/*.json']);
  assert.ok(pkg.exports['./icon']);
  assert.ok(!client.includes("require('@deepseek-ai/dsh-client-ui-primitives')"));
  assert.ok(!client.includes('require("@deepseek-ai/dsh-client-ui-primitives")'));
});

test('localization: Chinese and English dictionaries have identical keys', () => {
  const dicts = dictionaries();
  const zhKeys = Object.keys(dicts.zh).sort();
  const enKeys = Object.keys(dicts.en).sort();
  assert.deepEqual(zhKeys, enKeys);
  assert.ok(zhKeys.length > 80);
  for (const key of zhKeys) {
    assert.ok(typeof dicts.zh[key] === 'string' && dicts.zh[key].trim().length > 0, `empty zh.${key}`);
    assert.ok(typeof dicts.en[key] === 'string' && dicts.en[key].trim().length > 0, `empty en.${key}`);
  }
  const used = [...client.matchAll(/\bt\('([^']+)'/g)].map(match => match[1]);
  for (const key of new Set(used)) assert.ok(key in dicts.en, `missing translation for t('${key}')`);
});

test('localization: RPC-visible host error codes all have client translations', () => {
  const dicts = dictionaries();
  const codes = [
    'store_corrupt', 'store_unsupported_version', 'store_unavailable', 'write_failed',
    'backup_failed', 'backup_unavailable', 'not_corrupt', 'confirmation_required',
    'duplicate', 'empty', 'too_long', 'limit_full', 'char_limit', 'not_found',
    'disabled', 'bad_request', 'unsupported',
    'store_busy', 'lock_failed', 'preferences_write_failed',
    'preferences_unavailable', 'preferences_invalid',
  ];
  for (const code of codes) {
    assert.ok(`err_${code}` in dicts.zh, `missing zh err_${code}`);
    assert.ok(`err_${code}` in dicts.en, `missing en err_${code}`);
  }
  // These new codes must be present in the Host as well.
  for (const code of [
    'store_corrupt', 'store_unavailable', 'write_failed', 'backup_failed', 'backup_unavailable', 'not_corrupt',
    'store_busy', 'lock_failed', 'preferences_write_failed', 'preferences_unavailable', 'preferences_invalid',
  ]) {
    assert.ok(host.includes(`'${code}'`), `host does not mention ${code}`);
  }
});

test('plugin metadata and docs exist in both languages', () => {
  for (const locale of [localeZh, localeEn]) {
    assert.equal(typeof locale.meta.title, 'string');
    assert.ok(locale.meta.title.trim().length > 0);
    assert.equal(typeof locale.meta.description, 'string');
    assert.ok(locale.meta.description.trim().length > 0);
    assert.equal(locale.meta.detail, undefined);
  }
  const readme = read('README.md');
  assert.match(readme, /memories\.json\.bak/);
  assert.match(readme, /memories\.json\.corrupt-/);
  assert.match(readme, /preferences\.json/);
  assert.match(readme, /跨进程/);
  assert.ok(read('CHANGELOG.md').includes('1.0.1'));
  assert.ok(read('CHANGELOG.md').includes('1.1.0-alpha.1'));
  assert.ok(read('TEST-REPORT.md').length > 500);
  assert.match(readme, /TEST-REPORT\.md/);
});

test('client contains the concurrency and recovery guards required by the review', () => {
  assert.match(client, /busyRef = useRef\(false\)/);
  assert.match(client, /stateSeqRef = useRef\(0\)/);
  assert.match(client, /seq !== stateSeqRef\.current/);
  assert.match(client, /seq === stateSeqRef\.current/);
  assert.match(client, /store\.status !== 'ready'/);
  assert.match(client, /restoreBackup/);
  assert.match(client, /resetCorrupt/);
  assert.match(client, /renderWarnings/);
  assert.match(client, /preferencesUnavailableTitle/);
  assert.match(client, /preferencesMirrorWarning/);
  assert.match(client, /storeNoValidBackup/);
  assert.match(client, /storeBackupRotateWarning/);
  assert.match(client, /当前.*隐私开关.*保留|当前的隐私开关会保留/);
  assert.match(client, /pollDelay/);
  // No hard-coded loop that polls while the store is unavailable.
  assert.doesNotMatch(client, /setInterval\(/);
});

test('cordis patch registers only the local memory row with documented limits', () => {
  const patch = read('cordis.patch.yml');
  assert.match(patch, /id: dsh-memory/);
  assert.match(patch, /name: '@local\/dsh-memory'/);
  assert.match(patch, /maxMemories: 80/);
  assert.match(patch, /maxChars: 6000/);
  assert.match(patch, /maxItemChars: 300/);
  assert.ok(!patch.includes('autoExtract: false'));
});
