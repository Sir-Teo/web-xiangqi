import { useEffect, useInsertionEffect, useRef, useState } from 'react';
import type { DeferredModule } from '../utils/deferredModule';

/**
 * A module's handlers as stable functions, without the module in the startup bundle. Each
 * export takes the hook's context first, read from the last committed render's `context`
 * getter, so a handler sees what a `useCallback` closure from that render would. The module
 * is fetched as soon as the hook has mounted, after first paint; once it has loaded a
 * handler runs in the same task as the click, so it keeps the user's activation. A call
 * that comes before then runs when the module arrives. A handler may only return nothing
 * or a promise: an early call cannot answer in time.
 */
export type LazyActions<C, M> = {
  readonly [K in keyof M]: M[K] extends (ctx: C, ...args: infer A) => infer R
    ? (...args: A) => R extends Promise<unknown> ? R : void
    : never;
};

export function useLazyActions<C, M extends object>(module: DeferredModule<M>, context: () => C): LazyActions<C, M> {
  const contextRef = useRef(context);
  // Before any layout effect, so a child's effect calling a handler sees this render.
  useInsertionEffect(() => { contextRef.current = context; });
  useEffect(() => { void module.load().catch(() => undefined); }, [module]);
  const [actions] = useState(() => {
    const bound = new Map<PropertyKey, (...args: unknown[]) => unknown>();
    return new Proxy({}, {
      get: (_, name) => {
        let action = bound.get(name);
        if (!action) {
          action = (...args) => {
            const run = (loaded: M) => (loaded[name as keyof M] as (...all: unknown[]) => unknown)(contextRef.current(), ...args);
            const loaded = module.get();
            return loaded ? run(loaded) : module.load().then(run);
          };
          bound.set(name, action);
        }
        return action;
      },
    }) as LazyActions<C, M>;
  });
  return actions;
}
