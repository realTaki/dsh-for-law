#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const vendor = 'vendor/dsh-rm2trash';
const src = `${vendor}/src`;
const legacy = 'plugins/rm2trash';
const objectId = '(?:[a-f0-9]{40}|[a-f0-9]{64})';
const blobEntry = new RegExp(`^100(?:644|755) blob (${objectId})\\t(src/[^\\0]+)$`);
const exportsToVerify = {
  './plugins/rm2trash': `./${src}/index.js`,
  './plugins/rm2trash/fs-backend': `./${src}/fs-backend.js`,
};
const usage = 'Usage: node scripts/verify-rm2trash.mjs [--check|--verify-archive <tarball>]';

function inspect(path) {
  return lstatSync(path, { throwIfNoEntry: false });
}

function directory(path) {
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

function exact(actual, expected, error) {
  if (!actual.equals(expected)) throw new Error(error);
}

function verifyManifest(bytes, paths) {
  const manifest = JSON.parse(bytes);
  for (const [key, value] of Object.entries(exportsToVerify)) {
    if (manifest.exports?.[key] !== value || !paths.includes(value.slice(2))) {
      throw new Error(`Expected ${key} to export the pinned file ${value}`);
    }
  }
  const declared = (manifest.files ?? []).map(name => name.replace(/^(?:\.\/|\/)/, ''))
    .filter(name => name === 'vendor' || name.startsWith('vendor/'));
  if (declared.length !== 1 || declared[0] !== src) {
    throw new Error(`package.json files must allowlist only ${src} from vendor`);
  }
}

function source() {
  if (!inspect(join(root, '.git'))) throw new Error('Use a Git checkout, not a generated source archive');
  if (inspect(join(root, legacy))) throw new Error(`Unexpected legacy rm2trash copy at ${legacy}`);
  // The superproject index is authoritative, even if the gitlink is newly staged.
  const entry = git(['ls-files', '--stage', '-z', '--', vendor]).toString();
  const match = new RegExp(`^160000 (${objectId}) 0\\t${vendor}\\0$`).exec(entry);
  if (!match) throw new Error(`Expected one stage-0 gitlink for ${vendor} in the index`);
  const commit = match[1];
  const checkout = join(root, vendor);
  directory(join(root, 'vendor'));
  if (!inspect(join(checkout, '.git'))) {
    throw new Error(`Initialize the pinned source: git -c core.autocrlf=false submodule update --init --checkout -- ${vendor}`);
  }
  directory(checkout);
  directory(join(root, src));
  const gitRoot = git(['rev-parse', '--show-toplevel'], checkout).toString().trim();
  const head = git(['rev-parse', '--verify', 'HEAD^{commit}'], checkout).toString().trim();
  if (realpathSync(gitRoot) !== realpathSync(checkout) || head !== commit) {
    throw new Error(`${vendor} is not checked out at indexed gitlink ${commit} (HEAD ${head})`);
  }
  const entries = git(['ls-tree', '-z', commit, '--', 'src/'], checkout).toString().split('\0').filter(Boolean);
  const payload = new Map(entries.map(entry => {
    const blob = blobEntry.exec(entry);
    if (!blob || !/^src\/[\w-]+\.(?:js|ps1)$/.test(blob[2])) {
      throw new Error(`Expected a regular runtime blob in ${commit}:src, got ${entry}`);
    }
    const path = `${vendor}/${blob[2]}`;
    const bytes = git(['cat-file', 'blob', blob[1]], checkout);
    exact(regular(join(root, path)), bytes, `${path} differs from pinned blob`);
    return [path, bytes];
  }));
  verifyManifest(regular(join(root, 'package.json')), [...payload.keys()]);
  return { commit, payload };
}

function verifyArchive(path) {
  const tarball = resolve(path);
  const { commit, payload } = source();
  const members = command('tar', ['-tf', tarball]).toString().split(/\r?\n/).filter(Boolean);
  if (members.some(name => name === `package/${legacy}` || name.startsWith(`package/${legacy}/`))) {
    throw new Error(`Unexpected legacy rm2trash copy in tarball at package/${legacy}`);
  }
  const expected = [...payload.keys()].map(path => `package/${path}`).sort();
  const shipped = members.filter(name => name === 'package/vendor' || (name.startsWith('package/vendor/') &&
    !['package/vendor/', `package/${vendor}/`, `package/${src}/`].includes(name))).sort();
  if (JSON.stringify(shipped) !== JSON.stringify(expected)) {
    throw new Error(`Tarball must ship exactly the pinned runtime files at package/${src}`);
  }
  const manifest = 'package/package.json';
  if (members.filter(name => name === manifest).length !== 1) throw new Error('Expected one packed package.json');
  const entries = command('tar', ['-tvf', tarball, '--', manifest, ...expected]).toString().split(/\r?\n/).filter(Boolean);
  if (entries.length !== expected.length + 1 || entries.some(entry => !entry.startsWith('-'))) {
    throw new Error('Expected regular file tarball members');
  }
  // Only stream named, checked regular members; do not extract paths to disk.
  verifyManifest(command('tar', ['-xOf', tarball, '--', manifest]), [...payload.keys()]);
  for (const [path, bytes] of payload) {
    exact(command('tar', ['-xOf', tarball, '--', `package/${path}`]), bytes, `Tarball payload differs: package/${path}`);
  }
  console.log(`[rm2trash] Verified npm tarball for ${commit}: ${tarball}`);
}

try {
  const [mode = '--check', ...args] = process.argv.slice(2);
  if (mode === '--help' && !args.length) console.log(usage);
  else if (mode === '--check' && !args.length) console.log(`[rm2trash] Verified ${src} at ${source().commit}`);
  else if (mode === '--verify-archive' && args.length === 1) verifyArchive(args[0]);
  else throw new Error(usage);
} catch (error) {
  console.error(`[rm2trash] ${error.message}`);
  process.exitCode = 1;
}
