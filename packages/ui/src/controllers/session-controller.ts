import type { EditorSession, SessionState } from '@sealpixel/core';
import type { ReactiveController, ReactiveControllerHost } from 'lit';

/** Re-renders the host whenever the session state changes. */
export class SessionController implements ReactiveController {
  private unsubscribe: (() => void) | null = null;
  state: SessionState | null = null;

  constructor(
    private readonly host: ReactiveControllerHost,
    private _session: EditorSession | null,
  ) {
    host.addController(this);
    this.state = _session?.getState() ?? null;
  }

  get session(): EditorSession | null {
    return this._session;
  }

  set session(next: EditorSession | null) {
    if (next === this._session) return;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this._session = next;
    this.state = next?.getState() ?? null;
    this.hostConnected();
    this.host.requestUpdate();
  }

  hostConnected(): void {
    if (!this._session || this.unsubscribe) return;
    // The session may have moved on while the host was disconnected.
    this.state = this._session.getState();
    this.unsubscribe = this._session.subscribe((state) => {
      this.state = state;
      this.host.requestUpdate();
    });
  }

  hostDisconnected(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }
}
