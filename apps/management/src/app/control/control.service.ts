import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from '@microsoft/signalr';
import {
  CONTROL_HUB_PATH,
  HubEvents,
  HubMethods,
  defaultLightState,
  sanitizeLightState,
  type CreateSessionResponse,
  type JoinResult,
  type LightState,
  type StateRendered,
} from '@lumessa/protocol';

export type ConnStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

/**
 * Where this tab keeps its session (code + controller token), so a page refresh
 * rejoins as controller. `sessionStorage`: per tab, gone when the tab closes.
 */
const SESSION_KEY = 'lumessa:controllerSession';

function loadSession(): CreateSessionResponse | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<CreateSessionResponse>) : null;
    return saved?.code && saved.controllerToken ? (saved as CreateSessionResponse) : null;
  } catch {
    return null; // storage blocked or corrupt: start idle
  }
}

/**
 * True when the hub itself refused the call. `@microsoft/signalr` has no error
 * class for it: a server `HubException` arrives as a plain `Error` whose message
 * carries `HubException: …`, unlike transport failures (connection closed).
 */
function isServerRefusal(err: unknown): boolean {
  return err instanceof Error && err.message.includes('HubException:');
}

function saveSession(session: CreateSessionResponse | null): void {
  try {
    if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* storage blocked: the session just won't survive a refresh */
  }
}

/**
 * Controller-side realtime service. Creates a session over REST, joins the
 * SignalR hub as the controller (with the session's controller token), and
 * relays the working {@link LightState} (throttled). Exposes everything the UI
 * needs as signals — a natural fit for zoneless change detection.
 *
 * On construction it resumes a session this tab already holds (page refresh);
 * a refused rejoin — expired, or gone after a server restart — returns to idle.
 */
@Injectable({ providedIn: 'root' })
export class ControlService {
  /** Same-origin in dev; the Angular dev-server proxies /api and /hubs to the backend. */
  private readonly apiBase = '';
  private readonly minIntervalMs = 50;

  private readonly http = inject(HttpClient);

  private conn?: HubConnection;
  private lastSent = 0;
  private trailing?: ReturnType<typeof setTimeout>;

  readonly status = signal<ConnStatus>('idle');
  readonly clientConnected = signal(false);
  readonly session = signal<CreateSessionResponse | null>(null);
  readonly state = signal<LightState>(defaultLightState());

  /** Echo-back: `ts` of the last state we sent, and the last one the client confirmed rendering. */
  readonly lastSentTs = signal(0);
  readonly lastRenderedTs = signal(0);
  /** Round-trip time (ms) of the last confirmed frame: controller → server → client → back. */
  readonly roundTripMs = signal(0);

  constructor() {
    const saved = loadSession();
    if (saved) void this.resume(saved);
  }

  async startSession(): Promise<void> {
    this.status.set('connecting');
    try {
      const session = await firstValueFrom(
        this.http.post<CreateSessionResponse>(`${this.apiBase}/api/sessions`, {}),
      );
      this.session.set(session);
      saveSession(session);
      await this.connect(session);
    } catch (err) {
      this.status.set('disconnected');
      throw err;
    }
  }

  /** Rejoin a session this tab created before a refresh, adopting its last state. */
  private async resume(saved: CreateSessionResponse): Promise<void> {
    this.session.set(saved);
    this.status.set('connecting');
    try {
      const joined = await this.connect(saved);
      // Show what the headset is showing, not the defaults, so the next edit
      // doesn't jump the light back to them.
      if (joined?.state) this.state.set(sanitizeLightState(joined.state));
    } catch {
      this.status.set('disconnected'); // server unreachable: keep the session for the next refresh
    }
  }

  /** Merge a partial update into the working state and relay it (throttled). */
  update(patch: Partial<LightState>): void {
    const next = sanitizeLightState({ ...this.state(), ...patch });
    this.state.set(next);
    this.scheduleSend();
  }

  private async connect(session: CreateSessionResponse): Promise<JoinResult | null> {
    const conn = new HubConnectionBuilder()
      .withUrl(`${this.apiBase}${CONTROL_HUB_PATH}`)
      .withAutomaticReconnect()
      .configureLogging(LogLevel.Warning)
      .build();
    this.conn = conn;

    conn.on(HubEvents.clientJoined, () => {
      this.clientConnected.set(true);
      void this.pushState(); // resync the freshly joined client
    });
    conn.on(HubEvents.clientLeft, () => {
      this.clientConnected.set(false);
      this.lastRenderedTs.set(0); // no headset to confirm renders anymore
    });

    // Echo-back: the client confirms it rendered a frame (round-trip latency).
    conn.on(HubEvents.stateRendered, (payload: StateRendered) => {
      const ts = payload?.ts ?? 0;
      if (ts <= this.lastRenderedTs()) return; // ignore stale/out-of-order acks
      this.lastRenderedTs.set(ts);
      this.roundTripMs.set(Math.max(0, Date.now() - ts));
    });

    conn.onreconnecting(() => this.status.set('reconnecting'));
    conn.onreconnected(async () => {
      if (await this.join(conn, session)) this.status.set('connected');
    });
    conn.onclose(() => {
      if (this.conn === conn) this.status.set('disconnected');
    });

    await conn.start();
    const joined = await this.join(conn, session);
    if (joined) this.status.set('connected');
    return joined;
  }

  /**
   * `JoinAsController` with the session's token. A server refusal means the
   * session is gone for good (expired, or the server restarted), so drop it and
   * go idle. Anything else (the connection dropped mid-join) keeps the session
   * for the automatic reconnect or the next page load.
   */
  private async join(
    conn: HubConnection,
    session: CreateSessionResponse,
  ): Promise<JoinResult | null> {
    try {
      return await conn.invoke<JoinResult>(
        HubMethods.joinAsController,
        session.code,
        session.controllerToken,
      );
    } catch (err) {
      if (isServerRefusal(err)) this.endSession();
      else this.status.set('disconnected');
      return null;
    }
  }

  private endSession(): void {
    const conn = this.conn;
    this.conn = undefined;
    saveSession(null);
    this.session.set(null);
    this.clientConnected.set(false);
    this.lastRenderedTs.set(0);
    this.status.set('idle');
    void conn?.stop();
  }

  private scheduleSend(): void {
    const now = Date.now();
    const elapsed = now - this.lastSent;
    if (elapsed >= this.minIntervalMs) {
      this.lastSent = now;
      void this.pushState();
      return;
    }
    clearTimeout(this.trailing);
    this.trailing = setTimeout(() => {
      this.lastSent = Date.now();
      void this.pushState();
    }, this.minIntervalMs - elapsed);
  }

  private async pushState(): Promise<void> {
    if (this.conn?.state !== HubConnectionState.Connected) return;
    const ts = Date.now();
    this.lastSentTs.set(ts);
    try {
      await this.conn.invoke(HubMethods.sendState, { ...this.state(), ts });
    } catch {
      /* transient send failures are recovered by the next update */
    }
  }
}
