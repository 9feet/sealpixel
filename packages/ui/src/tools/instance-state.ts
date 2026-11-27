import type { UiToolContext } from '../tool.js';

/**
 * The built-in tools are module-level objects, shared by every editor on the
 * page. Their transient state (a selection, a drag, a pick in the panel) must
 * not be: a selection in one editor would show in the other. The editor marks
 * every context it builds with itself as the owner, and a tool keeps one
 * state object per owner.
 */
const owners = new WeakMap<UiToolContext, object>();
const states = new WeakMap<object, Map<() => unknown, unknown>>();

/** A context that no editor marked, such as one built in a test, shares this owner. */
const unowned = {};

/** Marks `ctx` as built by `owner`, so the tools keep their state for that owner. */
export function bindToolContext<C extends UiToolContext>(owner: object, ctx: C): C {
  owners.set(ctx, owner);
  return ctx;
}

/**
 * The tool state that `create` makes, once per owner of `ctx`. `create` is
 * the key, so every tool passes the same module-level function on each call.
 */
export function toolState<S>(ctx: UiToolContext, create: () => S): S {
  const owner = owners.get(ctx) ?? unowned;
  let byTool = states.get(owner);
  if (!byTool) {
    byTool = new Map();
    states.set(owner, byTool);
  }
  if (!byTool.has(create)) byTool.set(create, create());
  return byTool.get(create) as S;
}
