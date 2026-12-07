import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type CreateSessionResponse, type LightState, defaultLightState } from '@lumessa/protocol';
import { ControlService } from './control.service';

/**
 * The hub, faked at the `@microsoft/signalr` boundary: a tiny in-memory server
 * that knows which (code, controller token) pairs are live sessions and answers
 * `JoinAsController` the way the real hub does (result, or a HubException).
 */
// Hoisted above the bundle's imports, so no `async` and no class fields here:
// esbuild would reach for helpers from a chunk that isn't loaded yet.
const hub = vi.hoisted(() => {
  const sessions = new Map<string, { token: string; state?: unknown }>();
  const hubError = (msg: string) => Promise.reject(new Error(`HubException: ${msg}`));

  class FakeConnection {
    state: string;
    joins: [string, string][];
    stopped: boolean;
    reconnected?: () => Promise<void>;
    private closed?: () => void;

    constructor() {
      this.state = 'Disconnected';
      this.joins = [];
      this.stopped = false;
    }
    on(): void {}
    onreconnecting(): void {}
    onreconnected(fn: () => Promise<void>): void {
      this.reconnected = fn;
    }
    onclose(fn: () => void): void {
      this.closed = fn;
    }
    start(): Promise<void> {
      this.state = 'Connected';
      return Promise.resolve();
    }
    stop(): Promise<void> {
      this.stopped = true;
      this.state = 'Disconnected';
      this.closed?.();
      return Promise.resolve();
    }
    invoke(method: string, code: string, token: string): Promise<unknown> {
      // The hub refuses any code-only role but "client".
      if (method === 'JoinSession') return hubError('Joining as controller requires the controller token.');
      if (method !== 'JoinAsController') return Promise.resolve(undefined);
      this.joins.push([code, token]);
      const session = sessions.get(code);
      if (!session) return hubError('Session not found or expired.');
      if (session.token !== token) return hubError('Invalid controller token.');
      return Promise.resolve({ sessionId: `id-${code}`, role: 'controller', state: session.state });
    }
  }

  const connections: FakeConnection[] = [];
  class FakeBuilder {
    withUrl(): this {
      return this;
    }
    withAutomaticReconnect(): this {
      return this;
    }
    configureLogging(): this {
      return this;
    }
    build(): FakeConnection {
      const c = new FakeConnection();
      connections.push(c);
      return c;
    }
  }
  return { sessions, connections, FakeBuilder, last: () => connections[connections.length - 1] };
});

vi.mock('@microsoft/signalr', () => ({
  HubConnectionBuilder: hub.FakeBuilder,
  HubConnectionState: { Connected: 'Connected', Disconnected: 'Disconnected' },
  LogLevel: { Warning: 3 },
}));

const SESSION: CreateSessionResponse = {
  sessionId: 'id-K3F9Q2',
  code: 'K3F9Q2',
  joinUrl: 'https://join.example/?code=K3F9Q2',
  expiresAt: '2026-12-07T13:00:00Z',
  controllerToken: 'q0Zp-secret-token',
};

/** Unlike the defaults in every field the test reads. */
const SHOWN: LightState = {
  ...defaultLightState(),
  color: { r: 0, g: 200, b: 40 },
  brightness: 0.8,
  shape: { x: 0.25, y: 0.75, radius: 0.2 },
};

/** A fresh root injector: what a page load (or refresh) gives the app. */
function loadPage(): { control: ControlService; http: HttpTestingController } {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { control: TestBed.inject(ControlService), http: TestBed.inject(HttpTestingController) };
}

async function startSession(): Promise<ControlService> {
  const { control, http } = loadPage();
  const started = control.startSession();
  http.expectOne('/api/sessions').flush(SESSION);
  await started;
  return control;
}

describe('ControlService session', () => {
  afterEach(() => {
    sessionStorage.clear();
    hub.sessions.clear();
    hub.connections.length = 0;
  });

  it('joins with the controller token and rejoins it after a page refresh', async () => {
    hub.sessions.set(SESSION.code, { token: SESSION.controllerToken });
    const first = await startSession();
    expect(first.status()).toBe('connected');
    expect(hub.last().joins).toEqual([[SESSION.code, SESSION.controllerToken]]);

    hub.sessions.get(SESSION.code)!.state = SHOWN; // what the headset shows now
    const { control: reloaded } = loadPage();

    await vi.waitFor(() => expect(reloaded.status()).toBe('connected'));
    expect(hub.last().joins).toEqual([[SESSION.code, SESSION.controllerToken]]);
    expect(reloaded.session()).toEqual(SESSION);
    // The controller picks up what the headset shows instead of its defaults.
    expect(reloaded.state()).toMatchObject({
      color: SHOWN.color,
      brightness: SHOWN.brightness,
      shape: SHOWN.shape,
    });

    // A network blip: the automatic reconnect rejoins with the token too.
    await hub.last().reconnected!();
    expect(hub.last().joins).toEqual([
      [SESSION.code, SESSION.controllerToken],
      [SESSION.code, SESSION.controllerToken],
    ]);
    expect(reloaded.status()).toBe('connected');
  });

  it.each([
    [
      'on page refresh',
      async () => {
        const { control } = loadPage(); // the session expired while the tab was away
        await vi.waitFor(() => expect(hub.last()?.joins.length).toBe(1));
        return control;
      },
    ],
    [
      'on reconnect',
      async () => {
        hub.sessions.set(SESSION.code, { token: SESSION.controllerToken });
        const control = await startSession();
        hub.sessions.clear(); // the server restarted (in-memory sessions gone)
        await hub.last().reconnected!();
        return control;
      },
    ],
  ])('a refused rejoin %s forgets the session and returns to idle', async (_when, rejoin) => {
    sessionStorage.setItem('lumessa:controllerSession', JSON.stringify(SESSION));

    const control = await rejoin();

    expect(control.status()).toBe('idle');
    expect(control.session()).toBeNull();
    expect(sessionStorage.getItem('lumessa:controllerSession')).toBeNull();
    expect(hub.last().stopped).toBe(true);

    // And it stays forgotten: the next page load starts idle without dialing.
    const before = hub.connections.length;
    const { control: next } = loadPage();
    expect(next.session()).toBeNull();
    expect(hub.connections.length).toBe(before);
  });
});
