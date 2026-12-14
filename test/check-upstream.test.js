import assert from 'node:assert/strict';
import test from 'node:test';
import { compatibleDesktopVersions, fetchFeed, parseUpdateFeedYaml, requiredDshVersion } from '../scripts/installer/check-upstream.mjs';

test('suite and recycle backend must pin the same exact DSH release', () => {
  const pkg = dsh => ({ engines: { dsh } });
  const version = '0.3.0-rc.2';
  assert.equal(requiredDshVersion(pkg(version), pkg(version)), version);
  for (const invalid of [undefined, '', '^0.3.0-rc.2', '*', '0.3.x']) {
    assert.throws(() => requiredDshVersion(pkg(invalid), pkg(invalid)), /same exact/);
  }
  assert.throws(() => requiredDshVersion(pkg(version), pkg('0.2.2-rc.5')), /same exact/);
  assert.throws(() => requiredDshVersion(pkg(version), {}), /same exact/);
});

test('desktop release requires both feeds to match, including the prerelease suffix', () => {
  const pinned = '0.3.0-rc.2';
  assert.equal(compatibleDesktopVersions(pinned, pinned, pinned), true);
  for (const other of ['0.3.0-rc.1', '0.3.0-rc.3', '0.3.0', undefined]) {
    assert.equal(compatibleDesktopVersions(pinned, other, pinned), false);
    assert.equal(compatibleDesktopVersions(pinned, pinned, other), false);
    assert.equal(compatibleDesktopVersions(pinned, other, other), false);
  }
});

const winUrl = 'https://download.deepseek.com/dsh-desk/bin/win-x64/stable/deepseek-harness-0.3.0-rc.1-win-x64.exe';
const winSha = 'uHDwdrAlSFAOWN6ZL7r7wxlxheD09/08gfqX7Z2buo376X1mw9QrJvO29unMXWhmPHyQMAQ8CWmSRbxbox4E2g==';
const macZip = 'https://download.deepseek.com/dsh-desk/bin/mac-arm64/stable/deepseek-harness-0.3.0-rc.1-mac-arm64.zip';
const macSha = '5N4FgXyCUrnRKbCfLiTLij+oonCkXmnqtrvstivnqDJCVhqtuOIZlhk3v1ZBn0K8p1Y3dKTrVIyTJZMhnjbVSQ==';

// Feeds as published for 0.3.0-rc.1: long values are written as folded block scalars.
const winFeed = `version: 0.3.0-rc.1
files:
  - url: >-
      ${winUrl}
    size: 311474648
    sha512: >-
      ${winSha}
path: >-
  ${winUrl}
sha512: >-
  ${winSha}
stagingPercentage: 100
releaseDate: '2026-12-12T11:11:47.537Z'
`;
const macFeed = `version: 0.3.0-rc.1
files:
  - url: >-
      ${macZip}
    size: 375464817
    sha512: >-
      ${macSha}
path: >-
  ${macZip}
sha512: >-
  ${macSha}
stagingPercentage: 100
releaseDate: '2026-12-12T11:10:54.641Z'
`;

test('reads folded block scalars in the files list', () => {
  assert.deepEqual(parseUpdateFeedYaml(winFeed, '.exe'), {
    version: '0.3.0-rc.1', url: winUrl, sha512: winSha, matchedExt: true,
  });
});

test('reads folded block scalars at the top level', () => {
  const topOnly = winFeed.replace(/files:[\s\S]*?(?=path:)/, '');
  assert.deepEqual(parseUpdateFeedYaml(topOnly, '.exe'), {
    version: '0.3.0-rc.1', url: winUrl, sha512: winSha, matchedExt: true,
  });
});

test('still reads single-line values', () => {
  const feed = 'version: 0.2.2\nfiles:\n  - url: DeepSeek-Harness-0.2.2.dmg\n    sha512: abc==\n    size: 1\npath: DeepSeek-Harness-0.2.2.dmg\nsha512: abc==\n';
  assert.deepEqual(parseUpdateFeedYaml(feed, '.dmg'), {
    version: '0.2.2', url: 'DeepSeek-Harness-0.2.2.dmg', sha512: 'abc==', matchedExt: true,
  });
});

test('reads literal block scalars', () => {
  const feed = 'version: 1.0.0\npath: |\n  a.exe\nsha512: |-\n  xyz==\n';
  assert.deepEqual(parseUpdateFeedYaml(feed, '.exe'), {
    version: '1.0.0', url: 'a.exe', sha512: 'xyz==', matchedExt: true,
  });
});

test('reports when no file has the wanted extension', () => {
  const parsed = parseUpdateFeedYaml(macFeed, '.dmg');
  assert.equal(parsed.url, macZip);
  assert.equal(parsed.matchedExt, false);
});

function fakeFetch(feed, headStatus) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push([init.method || 'GET', url]);
    if ((init.method || 'GET') === 'HEAD') return { ok: headStatus === 200, status: headStatus };
    return { ok: true, status: 200, text: async () => feed };
  };
  return { calls, impl };
}

test('macOS: uses the .dmg next to the listed .zip, without the .zip checksum', async () => {
  const { calls, impl } = fakeFetch(macFeed, 200);
  const result = await fetchFeed('mac-arm64', { channel: 'stable', fetchImpl: impl });
  const dmg = macZip.replace(/\.zip$/, '.dmg');
  assert.equal(result.url, dmg);
  assert.equal(result.sha512, '');
  assert.deepEqual(calls[1], ['HEAD', dmg]);
});

test('macOS: fails clearly when the .dmg is not there', async () => {
  const { impl } = fakeFetch(macFeed, 404);
  await assert.rejects(fetchFeed('mac-arm64', { channel: 'stable', fetchImpl: impl }), /lists no \.dmg file.*HTTP 404/);
});

test('Windows: keeps the feed URL and checksum', async () => {
  const { calls, impl } = fakeFetch(winFeed, 200);
  const result = await fetchFeed('win-x64', { channel: 'stable', fetchImpl: impl });
  assert.equal(result.url, winUrl);
  assert.equal(result.sha512, winSha);
  assert.equal(calls.length, 1);
});
