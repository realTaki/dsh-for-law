#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const vendor = 'vendor/dsh-rm2trash';
const projection = 'plugins/rm2trash';
const provenance = 'provenance.json';
const files = [
  'index.js',
  'fs-backend.js',
  'rm-command.js',
  'target.js',
  'native.js',
  'windows-recycle.ps1',
];
const expectedNames = new Set([...files, provenance]);
const objectId = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const usage = 'Usage: node scripts/sync-rm2trash.mjs [--sync|--check|--verify-archive <tarball>]';

function inspect(path) {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  }
}

function directory(path, create = false) {
  if (!inspect(path) && create) mkdirSync(path);
  if (!inspect(path)?.isDirectory()) throw new Error(`Expected a real directory: ${path}`);
}

function regular(path) {
  if (!inspect(path)?.isFile()) throw new Error(`Expected a regular file: ${path}`);
  return readFileSync(path);
}

function command(file, args, cwd = root) {
  try {
    return execFileSync(file, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024 });
  } catch (error) {
    const detail = error.stderr?.toString().trim() || error.message;
    throw new Error(`${file} ${args.join(' ')}: ${detail}`);
  }
}

function git(args, cwd) {
  return command('git', ['--no-replace-objects', ...args], cwd);
}

function source() {
  // The superproject index is authoritative, even if the gitlink is newly staged.
  const entry = git(['ls-files', '--stage', '-z', '--', vendor]).toString();
  const match = /^160000 ([a-f0-9]{40}|[a-f0-9]{64}) 0\tvendor\/dsh-rm2trash\0$/.exec(entry);
  if (!match) throw new Error(`Expected one stage-0 gitlink for ${vendor} in the index`);
  const commit = match[1];
  const checkout = join(root, vendor);
  directory(join(root, 'vendor'));
  if (!inspect(join(checkout, '.git'))) {
    throw new Error(`Initialize the pinned source: git submodule update --init --checkout -- ${vendor}`);
  }
  directory(checkout);
  directory(join(checkout, 'src'));
  const gitRoot = git(['rev-parse', '--show-toplevel'], checkout).toString().trim();
  const head = git(['rev-parse', '--verify', 'HEAD^{commit}'], checkout).toString().trim();
  if (realpathSync(gitRoot) !== realpathSync(checkout) || head !== commit) {
    throw new Error(`${vendor} is not checked out at indexed gitlink ${commit} (HEAD ${head})`);
  }
  const payload = new Map(files.map(name => {
    const from = `src/${name}`;
    const entry = git(['ls-tree', '-z', commit, '--', from], checkout).toString();
    const blob = /^100(?:644|755) blob ([a-f0-9]+)\t([^\0]+)\0$/.exec(entry);
    if (!blob || !objectId.test(blob[1]) || blob[2] !== from) {
      throw new Error(`Expected a regular source blob: ${commit}:${from}`);
    }
    const bytes = git(['cat-file', 'blob', blob[1]], checkout);
    exact(regular(join(checkout, from)), bytes, `${vendor}/${from} differs from pinned blob`);
    return [name, bytes];
  }));
  return { commit, payload };
}

function manifest(commit, payload) {
  return Buffer.from(`${JSON.stringify({
    schemaVersion: 1,
    submodule: vendor,
    commit,
    files: files.map(name => ({ source: `src/${name}`, destination: name, sha256: sha256(payload.get(name)) })),
  }, null, 2)}\n`);
}

function exact(actual, expected, error) {
  if (!actual.equals(expected)) throw new Error(error);
}

function checkNames(names, location, requireAll) {
  for (const name of names) {
    if (!expectedNames.has(name)) throw new Error(`Unexpected entry: ${location}/${name}`);
  }
  if (requireAll && (names.length !== expectedNames.size || new Set(names).size !== names.length)) {
    throw new Error(`Missing or duplicate rm2trash package entries in ${location}`);
  }
}

function projectedPath(create = false) {
  directory(join(root, 'plugins'), create);
  const dir = join(root, projection);
  directory(dir, create);
  checkNames(readdirSync(dir), projection, !create);
  return dir;
}

function sync() {
  const { commit, payload } = source();
  const dir = projectedPath(true);
  payload.set(provenance, manifest(commit, payload));
  // Do not follow links or update hard-linked files in place.
  for (const name of payload.keys()) {
    const path = join(dir, name);
    const stat = inspect(path);
    if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error(`Refusing to overwrite non-private file: ${path}`);
  }
  for (const [name, bytes] of payload) writeFileSync(join(dir, name), bytes);
  console.log(`[rm2trash] Synced ${projection} from ${commit}`);
}

function check({ allowSourceArchive = false } = {}) {
  const dir = projectedPath();
  const payload = new Map(files.map(name => [name, regular(join(dir, name))]));
  const provenanceBytes = regular(join(dir, provenance));
  const { commit } = JSON.parse(provenanceBytes.toString('utf8'));
  if (typeof commit !== 'string' || !objectId.test(commit)) throw new Error('Invalid rm2trash provenance commit');
  exact(provenanceBytes, manifest(commit, payload), 'Noncanonical or stale rm2trash provenance; rerun --sync');
  if (!allowSourceArchive || inspect(join(root, '.git'))) {
    const pinned = source();
    if (pinned.commit !== commit) throw new Error(`rm2trash provenance does not match indexed gitlink ${pinned.commit}`);
    for (const name of files) exact(payload.get(name), pinned.payload.get(name), `Stale projected ${name}; rerun --sync`);
  }
  payload.set(provenance, provenanceBytes);
  return { commit, payload };
}

function verifyArchive(path) {
  const tarball = resolve(path);
  const { commit, payload } = check({ allowSourceArchive: true });
  // Read members via stdout; never extract package-controlled paths to disk.
  const prefix = `package/${projection}/`;
  const members = command('tar', ['-tf', tarball]).toString().split(/\r?\n/).filter(Boolean);
  if (members.some(name => /^package\/vendor(?:\/|$)/.test(name))) throw new Error('Submodule sources must not be shipped in the npm tarball');
  checkNames(members.filter(name => name.startsWith(prefix) && name !== prefix).map(name => name.slice(prefix.length)), prefix.slice(0, -1), true);
  const expected = [...payload.keys()].map(name => `${prefix}${name}`);
  const entries = command('tar', ['-tvf', tarball, '--', ...expected]).toString().split(/\r?\n/).filter(Boolean);
  if (entries.length !== expected.length || entries.some(entry => !entry.startsWith('-'))) {
    throw new Error('Expected each rm2trash tarball member to be a regular file');
  }
  for (const [name, bytes] of payload) {
    exact(command('tar', ['-xOf', tarball, '--', `${prefix}${name}`]), bytes, `Tarball payload differs: ${prefix}${name}`);
  }
  console.log(`[rm2trash] Verified npm tarball for ${commit}: ${tarball}`);
}

try {
  const [mode = '--sync', tarball, ...extra] = process.argv.slice(2);
  if (mode === '--help' && !tarball) console.log(usage);
  else if (mode === '--sync' && !tarball) sync();
  else if (mode === '--check' && !tarball) console.log(`[rm2trash] Verified ${projection} at ${check().commit}`);
  else if (mode === '--verify-archive' && tarball && !extra.length) verifyArchive(tarball);
  else throw new Error(usage);
} catch (error) {
  console.error(`[rm2trash] ${error.message}`);
  process.exitCode = 1;
}
