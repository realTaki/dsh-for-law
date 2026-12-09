import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const name = 'law-browser';
export const inject = ['tools'];

export function browserServerConfig() {
  return {
    serverName: 'playwright',
    transport: 'stdio',
    command: process.execPath,
    args: [fileURLToPath(new URL('./server.js', import.meta.url))],
    // A packaged DSH desktop host runs in Electron, not a standalone Node executable.
    env: process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {},
    startupTimeoutMs: 10000,
    failOnStartupError: false,
  };
}

export async function apply(ctx) {
  // Resolve the shipped bridge from the DSH installation, not the bundle or PATH.
  const anchor = process.env.DSH_INSTALL_DIR
    ? join(process.env.DSH_INSTALL_DIR, 'package.json')
    : process.resourcesPath
      ? join(process.resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'package.json')
      : process.argv[1];
  const fromHarness = createRequire(anchor);
  const mcp = await import(pathToFileURL(fromHarness.resolve('@deepseek-ai/dsh-mcp-client')).href);
  // Wait for the child to activate, but do not return its Fiber as an effect.
  await ctx.plugin(mcp, browserServerConfig());
}
