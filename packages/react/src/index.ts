import { createComponent, type EventName } from '@lit/react';
import {
  createEditorSession,
  type EditorSession,
  type ExportResult,
  type SealpixelError,
  type SessionOptions,
  type SessionState,
  type SourceDescriptor,
} from '@sealpixel/core';
import { SealpixelEditor as SealpixelEditorElement } from '@sealpixel/element';
import * as React from 'react';

export type { EditorSession, SessionOptions, SessionState } from '@sealpixel/core';

const LitSealpixelEditor = createComponent({
  react: React,
  tagName: 'sealpixel-editor',
  elementClass: SealpixelEditorElement,
  events: {
    onChange: 'sealpixel:change' as EventName<CustomEvent<{ log: unknown; index: number }>>,
    onProcess: 'sealpixel:process' as EventName<CustomEvent<ExportResult>>,
    onError: 'sealpixel:error' as EventName<CustomEvent<SealpixelError>>,
    onReady: 'sealpixel:ready' as EventName<CustomEvent<void>>,
    onLoad: 'sealpixel:load' as EventName<CustomEvent<SourceDescriptor>>,
  },
});

/**
 * `<SealpixelEditor>` for React 18 and 19. Props map to the element's properties.
 * Controlled: pass `editLog` and `onChange`; uncontrolled: `defaultEditLog`.
 */
export const SealpixelEditor: typeof LitSealpixelEditor = LitSealpixelEditor;

export type SealpixelEditorProps = React.ComponentProps<typeof SealpixelEditor>;

// #region headless
/**
 * Headless use: one session per component instance, state via
 * `useSyncExternalStore`. Dispose happens on unmount.
 */
export function useSealpixelSession(options: SessionOptions): {
  session: EditorSession;
  state: SessionState;
} {
  const [session, setSession] = React.useState(() => createEditorSession(options));
  const disposed = React.useRef<EditorSession | null>(null);
  const latestOptions = React.useRef(options);
  latestOptions.current = options;
  React.useEffect(() => {
    // StrictMode, and a component that React hides and shows again, run the
    // cleanup and then this effect again. The disposed session cannot be used
    // again, so replace it.
    if (disposed.current === session) {
      setSession(createEditorSession(latestOptions.current));
      return;
    }
    return () => {
      disposed.current = session;
      session.dispose();
    };
  }, [session]);
  const state = React.useSyncExternalStore(
    (listener) => session.subscribe(() => listener()),
    () => session.getState(),
    () => session.getState(),
  );
  return { session, state };
}
// #endregion headless
