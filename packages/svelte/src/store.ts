import {
  createEditorSession,
  type EditorSession,
  type SessionOptions,
  type SessionState,
} from '@sealpixel/core';

// #region headless
/**
 * Headless use in Svelte 5: a store-contract object (`subscribe`) plus the
 * session. Works with `$store` auto-subscription and with runes via
 * `fromStore`. Call `dispose()` in `onDestroy`.
 */
export function createSealpixelStore(options: SessionOptions): {
  session: EditorSession;
  subscribe: (run: (state: SessionState) => void) => () => void;
  dispose: () => void;
} {
  const session = createEditorSession(options);
  return {
    session,
    subscribe(run) {
      run(session.getState());
      return session.subscribe(run);
    },
    dispose: () => session.dispose(),
  };
}
// #endregion headless
