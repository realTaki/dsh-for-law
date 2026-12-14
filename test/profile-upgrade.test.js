import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// Exercise discovery through a real profile, not just the two top-level YAML
// files: Web also loads its own CUA and preset layers. No server is started.
test('DSH CLI accepts the suite in an isolated Web profile and resolves the legal preset', {
  skip: !process.env.DSH_INSTALL_DIR,
}, async t => {
  const install = process.env.DSH_INSTALL_DIR;
  const host = createRequire(join(install, 'package.json'));
  const suite = createRequire(import.meta.url);
  const { parseEntryYaml } = host('@deepseek-ai/cordis-plugin-include');
  const { getDshRuntimeVersion, evaluatePluginCompatibility } = host('@deepseek-ai/dsh-app-boot');
  const manifest = suite('../package.json');
  assert.equal(manifest.engines.dsh, getDshRuntimeVersion());
  assert.equal(evaluatePluginCompatibility(manifest), undefined);
  const root = fileURLToPath(new URL('../', import.meta.url));
  const home = await mkdtemp(join(await realpath(tmpdir()), 'law-profile-check-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const profile = join(home, 'profiles', 'lawcheck');
  await mkdir(join(profile, 'node_modules', '@dsh-for-law'), { recursive: true });
  await symlink(root, join(profile, 'node_modules', manifest.name), 'junction');
  await writeFile(join(profile, 'package.json'), JSON.stringify({
    name: 'dsh-profile-lawcheck', private: true, dependencies: { [manifest.name]: `link:${root}` },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', manifest.name] } },
  }));
  const dump = execFileSync(process.execPath, [join(install, 'lib/bin.js'), '--profile', 'lawcheck', '--dump-config'], {
    cwd: home, timeout: 20000, encoding: 'utf8',
    env: { ...process.env, DSH_HOME: home, DSH_TELEMETRY_DISABLED: '1', ELECTRON_RUN_AS_NODE: '1' },
  });
  const rows = parseEntryYaml(dump);
  const row = id => {
    const matches = rows.filter(item => item.id === id);
    assert.equal(matches.length, 1, id);
    return matches[0];
  };
  assert.equal(row('agent-preset-registry').config.selectedDefault, 'legal-workbench');
  assert.equal(row('fs-sandbox').disabled, true);
  assert.notEqual(row('law-rm2trash-fs').disabled, true);
  assert.equal(row('ui-cua').name, '@deepseek-ai/dsh-cua');
  assert.equal(row('speech-to-text').config.defaultProvider, 'sensevoice-local');
  // --dump-config-schema cannot project custom tree carriers (including the
  // built-in presets). Validate their actual plugin Config functions instead.
  function validate(entry) {
    if (entry.name === 'cordis:group') return entry.config.forEach(validate);
    const mod = entry.name.startsWith('@deepseek-ai/') ? host(entry.name) : suite(entry.name);
    const config = mod.Config ?? mod.default?.Config;
    if (config) {
      const parsed = config(entry.config ?? {});
      for (const key of Object.keys(entry.config ?? {})) assert.ok(Object.hasOwn(parsed, key), `${entry.id}.${key}`);
    }
  }
  for (const id of ['agent-preset-registry', 'permission', 'session-log-deepseek', 'speech-to-text', 'preset-legal-workbench']) validate(row(id));
  row('preset-legal-workbench').config.plugins.forEach(validate);
});
