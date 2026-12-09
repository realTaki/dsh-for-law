// Stdio gate for the pinned Playwright MCP. Keep only ordinary browser operations.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';

const allowed = new Set([
  'browser_navigate', 'browser_navigate_back', 'browser_snapshot',
  'browser_click', 'browser_type', 'browser_fill_form', 'browser_press_key',
  'browser_select_option', 'browser_hover', 'browser_tabs', 'browser_wait_for',
  'browser_handle_dialog', 'browser_close',
]);
const require = createRequire(import.meta.url);
const cli = join(dirname(require.resolve('@playwright/mcp/package.json')), 'cli.js');
const child = spawn(process.execPath, [cli, '--browser', 'chrome', '--isolated', '--no-webmcp'], {
  stdio: ['pipe', 'pipe', 'inherit'],
});
const input = createInterface({ input: process.stdin });
const output = createInterface({ input: child.stdout });
const lists = new Set();
function send(message) { process.stdout.write(`${JSON.stringify(message)}\n`); }

input.on('line', line => {
  const message = JSON.parse(line);
  if (message.method === 'tools/call' && !allowed.has(message.params?.name)) {
    if (message.id !== undefined) send({ jsonrpc: '2.0', id: message.id, error: { code: -32602, message: 'Browser operation is not enabled in Legal Workbench' } });
    return;
  }
  if (message.method === 'tools/list') lists.add(message.id);
  child.stdin.write(`${line}\n`);
});
output.on('line', line => {
  const message = JSON.parse(line);
  if (lists.delete(message.id) && Array.isArray(message.result?.tools)) {
    message.result.tools = message.result.tools.filter(tool => allowed.has(tool.name));
  }
  send(message);
});
input.on('close', () => child.stdin.end());
child.stdin.on('error', () => input.close());
child.on('error', error => { console.error(error.message); process.exitCode = 1; input.close(); });
child.on('close', code => { process.exitCode = code ?? 0; input.close(); process.stdin.pause(); });
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => { input.close(); process.stdin.pause(); child.kill(signal); });
