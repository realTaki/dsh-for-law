// Test-only plugin: copy outside the suite package before mounting via --patch.
import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';

export const name = 'law-contract-profile-smoke';
export const inject = ['agentPresets', 'tools', 'skills'];

export function apply(ctx) {
  const controller = new AbortController();
  ctx.effect(() => () => controller.abort());
  void verify(ctx, controller.signal).then(
    () => console.log('LAW_CONTRACT_PROFILE_SMOKE_PASS'),
    error => { if (!controller.signal.aborted) console.error('LAW_CONTRACT_PROFILE_SMOKE_FAIL', error); },
  );
}

async function verify(ctx, signal) {
  const deadline = Date.now() + 12_000;
  while (!(await ctx.agentPresets.list()).some(preset => preset.id === 'legal-workbench')) {
    assert(Date.now() < deadline, 'legal-workbench did not register');
    await setTimeout(100, undefined, { signal });
  }
  const legal = await ctx.agentPresets.acquireScope('legal-workbench');
  try {
    assert(ctx.tools.get('contract_diff', legal.key), 'contract_diff not registered');
    const skill = await ctx.skills.get('law-contract-version-review', { scope: legal.key });
    assert.match(skill?.content ?? '', /尚待补齐/);
  } finally {
    await legal[Symbol.asyncDispose]();
  }
  const standard = await ctx.agentPresets.acquireScope('standard');
  try {
    assert(!ctx.tools.get('contract_diff', standard.key), 'contract_diff escaped legal scope');
    assert(!await ctx.skills.get('law-contract-version-review', { scope: standard.key }), 'skill escaped legal scope');
  } finally {
    await standard[Symbol.asyncDispose]();
  }
}
