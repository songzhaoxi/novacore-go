import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const prefix = process.env.DSH_TEST_PREFIX ?? process.env.DSH_PREFIX;
test('精确相等的插件版本直接通过，区间仍交给 semver', {
  skip: !prefix && '请设置 DSH_PREFIX 指向已准备的引擎',
}, async t => {
  const boot = join(resolve(prefix), 'node_modules/@deepseek-ai/dsh-app-boot/lib/index.js');
  const semver = createRequire(boot)('semver');
  const { evaluatePluginCompatibility } = await import(pathToFileURL(boot));
  const matches = t.mock.method(semver, 'satisfies');
  const version = '0.3.0-rc.2';
  const plugin = { name: 'sample', version: '1.0.0' };
  const check = range => evaluatePluginCompatibility({ ...plugin, engines: { dsh: range } }, {}, version);
  assert.equal(check(version), undefined);
  assert.equal(matches.mock.callCount(), 0);
  assert.deepEqual(check('>=1.0.0').requirements, { 'engines.dsh': '>=1.0.0' });
  // NovaCore compat window: market ranges satisfied by a released engine in
  // 0.2.2-rc.1..0.3.0-rc.4 pass on 0.3.0-rc.2; anything newer still fails.
  assert.equal(check('^0.1.0-rc.7 || ^0.2.0-rc.2 || 0.2.2-rc.1'), undefined);
  assert.equal(check('>=0.2.1-rc.2 <0.3.0-0'), undefined);
  assert.equal(check('>=0.2.2-rc.3 <0.2.3-0 || >=0.2.3-alpha.2 <0.2.4-0'), undefined);
  assert.equal(check('>=0.2.2-rc.5 <0.2.3-0 || >=0.2.3-alpha.2 <0.2.4-0'), undefined);
  assert.equal(check('^0.2.3-alpha.4'), undefined);
  assert.equal(check('^0.3.0-rc.4'), undefined);
  assert.deepEqual(check('^0.3.0-rc.5').requirements, { 'engines.dsh': '^0.3.0-rc.5' });
});
