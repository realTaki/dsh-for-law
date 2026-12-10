import { sourceProjection } from '../sources/model.js';

export const inject = ['sessionProjections'];

export async function apply(ctx) {
  await ctx.sessionProjections.register(sourceProjection);
}
