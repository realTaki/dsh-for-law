import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { MAX_DOCX_BYTES } from './docx.js';

// v0.2.2's composed fs has no binary write method. This fixed writer runs ONLY
// inside DSH's process sandbox, in the session cwd, with no shell, external
// package, or document-derived argv. The hard link publishes atomically without
// replacing a file, symlink, or directory with the same name.
const writer = `
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const [name, size, digest] = process.argv.slice(1);
if (!/^合同修订稿-[a-f0-9-]{36}\\.docx$/.test(name) || !/^\\d{1,8}$/.test(size)) process.exit(2);
const data = fs.readFileSync(0);
if (data.length !== Number(size) || createHash('sha256').update(data).digest('hex') !== digest) process.exit(2);
const dir = fs.mkdtempSync('.law-review-');
const temp = dir + '/draft';
try {
  fs.writeFileSync(temp, data, { flag: 'wx', mode: 0o600, flush: true });
  fs.linkSync(temp, name);
} finally {
  try { fs.unlinkSync(temp); } catch {}
  try { fs.rmdirSync(dir); } catch {}
}
`;

export async function writeRevisionFile(ctx, agent, cwd, bytes, signal) {
  const sandbox = ctx.get('sandbox');
  const policy = ctx.get('sandboxPolicy')?.resolve({ session: agent.session });
  const subprocess = ctx.get('subprocess');
  if (!sandbox || !policy || !subprocess) throw new Error('当前工作台未挂载受控文件导出；没有写入。');
  if (policy.mode === 'read-only') throw new Error('当前会话为只读，未写入修订稿。');
  if (!bytes.byteLength || bytes.byteLength > MAX_DOCX_BYTES + 1024 * 1024) throw new Error('生成的修订稿大小超出导出上限，未写入。');
  // Restrict to a local workspace and the session's current policy root. Never
  // run this code unconfined, even when the session itself has broader rights.
  if (ctx.fs.processPathFromHostPath(cwd) === undefined) throw new Error('远程工作区暂不支持修订稿导出。');
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
  const target = await ctx.fs.resolve(cwd, { cwd, signal: deadline });
  const root = await ctx.fs.resolve(policy.workspaceRoot, { cwd, signal: deadline });
  const directory = ctx.fs.processPath(target);
  if (directory !== ctx.fs.processPath(root) || (await ctx.fs.stat(target, deadline))?.type !== 'directory') {
    throw new Error('会话目录不在当前允许的工作目录内，未写入修订稿。');
  }
  const executable = await subprocess.resolveExecutable(process.execPath, undefined, deadline);
  const filename = `合同修订稿-${randomUUID()}.docx`;
  const digest = createHash('sha256').update(bytes).digest('hex');
  const confined = await sandbox.confine([executable, '-e', writer, filename, String(bytes.byteLength), digest], {
    mode: 'workspace-write', workspaceRoot: directory, sessionId: agent.session.id,
  }, deadline);
  if (confined.enforcement !== 'full') throw new Error('当前环境无法完全隔离写入，未导出修订稿。');
  deadline.throwIfAborted();
  const handle = subprocess.spawn({
    argv: confined.argv, cwd: directory, signal: deadline, graceMs: 1000,
    env: { NODE_OPTIONS: undefined, NODE_PATH: undefined, ELECTRON_RUN_AS_NODE: process.versions.electron ? '1' : undefined },
    stdio: { stdin: 'pipe', stdout: { maxBytes: 1024 }, stderr: { maxBytes: 2048 } },
  });
  const send = handle.stdin ? pipeline(Readable.from([bytes]), handle.stdin, { signal: deadline })
    : Promise.reject(new Error('导出进程未建立二进制输入。'));
  const [sent, exited] = await Promise.allSettled([send, handle.done]);
  if (sent.status !== 'fulfilled' || exited.status !== 'fulfilled' || exited.value.exitCode !== 0) {
    throw new Error(`导出未确认成功。请检查会话目录是否可写，以及是否已出现 ${filename}，再决定是否重试。`);
  }
  return filename;
}
