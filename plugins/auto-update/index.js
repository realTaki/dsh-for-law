const PACKAGE_NAME = '@dsh-for-law/legal-suite';
const REPOSITORY = 'realTaki/dsh-for-law';
const API = `https://api.github.com/repos/${REPOSITORY}`;
const TOKEN_ENV = 'DSH_FOR_LAW_GITHUB_TOKEN';
const MAX_MANIFEST_BYTES = 128 * 1024;
const FIRST_CHECK_MS = 5 * 60_000;
const CHECK_INTERVAL_MS = 6 * 60 * 60_000;
const SHA = /^[0-9a-f]{40}$/i;
const STABLE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const INSTALLED_VERSION = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[\da-z.-]+)?(?:\+[\da-z.-]+)?$/i;
// DSH HMR can reload this module before the old module's update promise settles.
const CHECKS = globalThis[Symbol.for('dsh-for-law.auto-update.checks')] ??= new WeakMap();

export const inject = ['pluginManager'];

function eligibleSource(bundle) {
  if (bundle?.installed !== true || bundle.enabled !== true || bundle.availability !== 'profile' ||
      bundle.update !== 'git' || bundle.error !== undefined || typeof bundle.version !== 'string' ||
      typeof bundle.source !== 'string' || bundle.source.length > 256) return;
  // Match only the official repository root, including pnpm's saved Git transports.
  const match = /^(github:|(?:git\+)?(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/)|git@github\.com:)(realTaki\/dsh-for-law)(?:\.git)?\/?#([0-9a-f]{40})(?:&path:\/*)?$/i.exec(bundle.source);
  if (!match) return;
  // Preserve SSH when the existing private installation relies on it, and preserve the
  // repository path's case: DSH compares it exactly when checking the Git origin.
  const transport = /ssh:\/\/|^git@/i.test(match[1]) ? 'ssh://git@' : 'https://';
  return { url: `git+${transport}github.com/${match[2]}.git`, commit: match[3].toLowerCase(), usesHostedArchive: transport === 'https://' };
}

function isNewer(version, installed) {
  const target = STABLE_VERSION.exec(version);
  const current = INSTALLED_VERSION.exec(installed);
  if (!target || !current) return false;
  for (let i = 1; i <= 3; i++) {
    const a = BigInt(target[i]);
    const b = BigInt(current[i]);
    if (a !== b) return a > b;
  }
  return current[4] !== undefined; // A stable release supersedes its prereleases.
}

function githubReader(fetch, signal, token) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'dsh-for-law-auto-update' };
  if (token) {
    if (!/^[A-Za-z0-9_]+$/.test(token)) throw new Error(`Invalid ${TOKEN_ENV} format.`);
    headers.Authorization = `Bearer ${token}`;
  }
  // Paths are constructed here from fixed endpoints, validated tags and SHAs.
  // Never forward the token to a URL from a response (including redirects).
  return async (path, allowMissing = false) => {
    const response = await fetch(`${API}${path}`, { signal, redirect: 'error', headers });
    if (allowMissing && response.status === 404) return null;
    if (response.status === 404) {
      throw new Error(`GitHub update source not accessible (HTTP 404); for a private repository check ${TOKEN_ENV}.`);
    }
    if (!response.ok) throw new Error(`GitHub update check returned HTTP ${response.status}`);
    return response.json();
  };
}

async function tagCommit(readGitHub, tag) {
  // Resolve the named tag, not release.target_commitish (often a branch name).
  const ref = await readGitHub(`/git/ref/tags/${encodeURIComponent(tag)}`);
  if (ref?.ref !== `refs/tags/${tag}`) throw new Error('GitHub returned an unexpected tag ref');
  let object = ref.object;
  for (let depth = 0; depth < 5; depth++) {
    if (typeof object?.sha !== 'string' || !SHA.test(object.sha)) break;
    if (object.type === 'commit') return object.sha.toLowerCase();
    if (object.type !== 'tag') break;
    const annotated = await readGitHub(`/git/tags/${object.sha}`);
    if (annotated?.sha !== object.sha) break;
    object = annotated.object;
  }
  throw new Error('Stable release tag did not resolve to a Git commit');
}

async function releaseManifest(readGitHub, commit) {
  const file = await readGitHub(`/contents/package.json?ref=${commit}`);
  if (file?.type !== 'file' || file.encoding !== 'base64' || !Number.isInteger(file.size) ||
      file.size <= 0 || file.size > MAX_MANIFEST_BYTES || typeof file.content !== 'string' ||
      file.content.length > MAX_MANIFEST_BYTES * 2) {
    throw new Error('GitHub did not return the pinned package manifest');
  }
  const body = Buffer.from(file.content, 'base64');
  if (body.length !== file.size) throw new Error('Pinned package manifest was incomplete');
  return JSON.parse(body.toString('utf8'));
}

export async function checkForUpdate(manager, { fetch = globalThis.fetch, signal, token = process.env[TOKEN_ENV]?.trim() } = {}) {
  const findBundle = async () => (await manager.listBundles()).find(bundle => bundle.name === PACKAGE_NAME);
  const installed = await findBundle();
  signal?.throwIfAborted();
  const source = eligibleSource(installed);
  if (!source) return { status: 'unsupported-installation' };

  const checkSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(20_000)])
    : AbortSignal.timeout(20_000);
  const readGitHub = githubReader(fetch, checkSignal, token);
  const release = await readGitHub('/releases/latest', true);
  // GitHub also returns 404 for a private repository without access.
  if (release === null) {
    await readGitHub('');
    return { status: 'no-stable-release' };
  }
  const tag = release?.tag_name;
  if (release?.draft !== false || release.prerelease !== false || typeof tag !== 'string' || tag.length > 128) {
    return { status: 'no-stable-release' };
  }
  const version = tag.replace(/^v/, '');
  if (!STABLE_VERSION.test(version)) return { status: 'no-stable-release' };
  if (!isNewer(version, installed.version)) return { status: 'up-to-date' };

  const commit = await tagCommit(readGitHub, tag);
  if (commit === source.commit) throw new Error('Newer release points to the installed commit');
  const manifest = await releaseManifest(readGitHub, commit);
  if (manifest?.name !== PACKAGE_NAME || manifest.version !== version || manifest.dsh?.bundle?.patch !== './cordis.patch.yml') {
    throw new Error('Pinned release manifest does not match the legal suite and release version');
  }
  // The bundled pnpm fetches public GitHub HTTPS specs as source archives, which omit gitlink contents.
  if (source.usesHostedArchive && ['./plugins/rm2trash', './plugins/rm2trash/fs-backend'].some(key =>
    typeof manifest.exports?.[key] === 'string' && manifest.exports[key].startsWith('./vendor/dsh-rm2trash/'))) {
    throw new Error('GitHub HTTPS archives omit the required rm2trash submodule. Install the verified legal-suite .tgz or desktop installer from GitHub Releases instead.');
  }

  // A manual change while checking should take precedence. From here on, DSH owns the
  // installation and rollback; disposing this plugin must not cancel its own replacement.
  const current = await findBundle();
  checkSignal.throwIfAborted();
  if (!eligibleSource(current) || current.source !== installed.source || current.version !== installed.version) {
    return { status: 'installation-changed' };
  }
  const spec = `${source.url}#${commit}`;
  const update = await manager.updateBundle(PACKAGE_NAME, version, { spec });
  return { status: 'update-finished', version, update };
}

function logResult(result) {
  if (result.status === 'unsupported-installation') {
    console.warn('[law-auto-update] Skipped: local directory and .tgz installs do not auto-update. Install a newer verified .tgz or desktop installer manually.');
  } else if (result.status === 'no-stable-release') {
    console.info('[law-auto-update] No eligible stable GitHub Release.');
  } else if (result.status === 'up-to-date') {
    console.info('[law-auto-update] No newer stable version.');
  }
  if (result.status !== 'update-finished') return;
  const { version, update } = result;
  const { application, error } = update.result;
  if (application === 'applied') {
    console.info(`[law-auto-update] Updated to ${version}.`);
  } else if (application === 'restart-required') {
    console.info(`[law-auto-update] Saved ${version}; restart DSH to load it.`);
  } else {
    const restore = update.restore ? `; restore=${update.restore.application}` : '';
    const approval = update.result.pendingBuilds?.length ? '; manual build approval required' : '';
    console.warn(`[law-auto-update] ${version}: ${application} at ${update.step}${error?.code ? ` (${error.code})` : ''}${restore}${approval}. See DSH plugin manager logs.`);
  }
}

export function apply(ctx) {
  const manager = ctx.pluginManager;
  // Cordis returns a fresh service proxy on access. Key by the shared Host root so
  // a new fiber still sees the in-flight update or cooldown of the disposed one.
  const host = ctx[Symbol.for('cordis.root')];
  const state = CHECKS.get(host) ?? { running: false, nextAt: 0, restartRequired: false };
  CHECKS.set(host, state);
  ctx.effect(() => {
    const controller = new AbortController();
    let timer;
    const schedule = delay => { timer = setTimeout(run, delay); timer.unref?.(); };
    async function run() {
      if (controller.signal.aborted || state.restartRequired) return;
      if (!state.running && Date.now() >= state.nextAt) {
        state.running = true;
        try {
          const result = await checkForUpdate(manager, { signal: controller.signal });
          state.restartRequired = result.update?.result.application === 'restart-required';
          logResult(result);
        } catch (error) {
          if (!controller.signal.aborted || error !== controller.signal.reason) {
            console.warn('[law-auto-update] Check or installation failed:', error);
          }
        } finally {
          state.running = false;
          state.nextAt = Date.now() + CHECK_INTERVAL_MS;
        }
      }
      if (!controller.signal.aborted && !state.restartRequired) {
        schedule(Math.max(FIRST_CHECK_MS, state.nextAt - Date.now()));
      }
    }
    if (!state.restartRequired) schedule(FIRST_CHECK_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });
}
