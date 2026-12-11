#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ORIGIN = process.env.DSH_DOWNLOAD_ORIGIN || 'https://download.deepseek.com';
const CHANNEL = process.env.DSH_CHANNEL || 'stable';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const TARGETS = {
  'mac-arm64': { suffix: '-mac.yml', ext: '.dmg' },
  'win-x64': { suffix: '.yml', ext: '.exe' },
};

/**
 * Minimal parser for electron-updater YAML feeds (stable.yml / stable-mac.yml).
 * Extracts top-level version/path/sha512 and the first matching installer entry in `files:`.
 */
export function parseUpdateFeedYaml(yamlText, preferredExt) {
  if (typeof yamlText !== 'string' || !yamlText.trim()) {
    throw new Error('Empty update feed YAML');
  }
  const lines = yamlText.replace(/\r\n/g, '\n').split('\n');
  let version = '';
  let topPath = '';
  let topSha512 = '';
  const files = [];
  let inFiles = false;
  let currentFile = null;

  const unquote = (raw) => {
    const trimmed = raw.trim();
    if ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
        (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
      return trimmed.slice(1, -1);
    }
    return trimmed;
  };

  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;

    if (/^files:\s*$/.test(line)) {
      inFiles = true;
      continue;
    }

    if (inFiles && /^\S/.test(line)) {
      inFiles = false;
      currentFile = null;
    }

    if (inFiles) {
      const itemMatch = /^\s*-\s*([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
      if (itemMatch) {
        currentFile = { [itemMatch[1]]: unquote(itemMatch[2]) };
        files.push(currentFile);
        continue;
      }
      const propMatch = /^\s+([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
      if (propMatch && currentFile) {
        currentFile[propMatch[1]] = unquote(propMatch[2]);
      }
      continue;
    }

    const topMatch = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!topMatch) continue;
    const [, key, rawVal] = topMatch;
    const val = unquote(rawVal);
    if (key === 'version') version = val;
    else if (key === 'path') topPath = val;
    else if (key === 'sha512') topSha512 = val;
  }

  if (!version) {
    throw new Error('Missing `version` field in update feed YAML');
  }

  let chosen = null;
  if (preferredExt) {
    chosen = files.find((f) => typeof f.url === 'string' && f.url.toLowerCase().endsWith(preferredExt));
  }
  if (!chosen && files.length > 0) {
    chosen = files[0];
  }

  const url = chosen?.url || topPath;
  const sha512 = chosen?.sha512 || topSha512;
  if (!url) {
    throw new Error('Missing installer URL/path in update feed YAML');
  }

  return { version, url, sha512 };
}

export function resolveArtifactUrl(rawUrl, target, origin = ORIGIN) {
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  const cleanOrigin = origin.replace(/\/+$/, '');
  const cleanPath = rawUrl.replace(/^\/+/, '');
  if (cleanPath.startsWith('dsh-desk/')) return `${cleanOrigin}/${cleanPath}`;
  return `${cleanOrigin}/dsh-desk/bin/${target}/${cleanPath}`;
}

export function buildReleaseTag({ lawVersion, dshVersion, shortSha }) {
  const sanitize = (s) => String(s).replace(/[^A-Za-z0-9._-]/g, '-');
  return `desktop-v${sanitize(lawVersion)}-dsh-${sanitize(dshVersion)}-${sanitize(shortSha)}`;
}

async function fetchFeed(target, { origin = ORIGIN, channel = CHANNEL, fetchImpl = globalThis.fetch } = {}) {
  const meta = TARGETS[target];
  if (!meta) throw new Error(`Unsupported target: ${target}`);
  const feedUrl = `${origin.replace(/\/+$/, '')}/dsh-desk/feeds/${target}/${channel}${meta.suffix}`;
  const res = await fetchImpl(feedUrl, {
    headers: { 'User-Agent': 'dsh-for-law-desktop-ci' },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${feedUrl}: HTTP ${res.status}`);
  }
  const text = await res.text();
  const parsed = parseUpdateFeedYaml(text, meta.ext);
  return {
    target,
    feedUrl,
    version: parsed.version,
    url: resolveArtifactUrl(parsed.url, target, origin),
    sha512: parsed.sha512 || '',
  };
}

function readLocalSuiteInfo(repoRoot = REPO_ROOT) {
  const pkg = JSON.parse(readFileSync(resolve(repoRoot, 'package.json'), 'utf8'));
  const commitSha = (process.env.GITHUB_SHA || execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' })).trim();
  return {
    name: pkg.name,
    version: pkg.version,
    commitSha,
    shortSha: commitSha.slice(0, 7),
  };
}

function writeGithubOutput(outputs) {
  const outputPath = process.env.GITHUB_OUTPUT;
  if (!outputPath) return;
  const lines = Object.entries(outputs).map(([k, v]) => `${k}=${String(v ?? '')}`);
  appendFileSync(outputPath, `${lines.join('\n')}\n`, 'utf8');
}

async function main() {
  const suite = readLocalSuiteInfo();
  const [macArm64, winX64] = await Promise.all([
    fetchFeed('mac-arm64'),
    fetchFeed('win-x64'),
  ]);

  // Prefer mac-arm64 version as canonical DSH version; note if targets differ.
  const dshVersion = macArm64.version === winX64.version
    ? macArm64.version
    : `${macArm64.version}-win-${winX64.version}`;

  const releaseTag = buildReleaseTag({
    lawVersion: suite.version,
    dshVersion: macArm64.version,
    shortSha: suite.shortSha,
  });

  const result = {
    channel: CHANNEL,
    suite,
    dshVersion,
    releaseTag,
    targets: {
      'mac-arm64': macArm64,
      'win-x64': winX64,
    },
  };

  writeGithubOutput({
    law_version: suite.version,
    law_commit_sha: suite.commitSha,
    law_short_sha: suite.shortSha,
    dsh_version: dshVersion,
    dsh_mac_version: macArm64.version,
    dsh_mac_url: macArm64.url,
    dsh_mac_sha512: macArm64.sha512,
    dsh_win_version: winX64.version,
    dsh_win_url: winX64.url,
    dsh_win_sha512: winX64.sha512,
    release_tag: releaseTag,
  });

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`[check-upstream] ${err.message}`);
    process.exit(1);
  });
}
