import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type CreateSessionResponse, type LightState, defaultLightState } from '@lumessa/protocol';
import { ControlService } from './control.service';

/**
 * The hub, faked at the `@microsoft/signalr` boundary: a tiny in-memory server
 * that knows which (code, controller token) pairs are live sessions and answers
 * `JoinAsController` the way the real hub does (result, or a HubException).
 * `net` breaks the network instead: the server can't be reached, or the
 * connection drops while a join is in flight.
 */
// Hoisted above the bundle's imports, so no `async` and no class fields here:
// esbuild would reach for helpers from a chunk that isn't loaded yet.
const hub = vi.hoisted(() => {
  const sessions = new Map<string, { token: string; state?: unknown }>();
  const net = { down: false, dropsJoins: false };
  // What @microsoft/signalr rejects with when the server throws a HubException.
  const hubError = (method: string, msg: string) =>
    Promise.reject(
      new Error(
        `An unexpected error occurred invoking '${method}' on the server. HubException: ${msg}`,
      ),
    );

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
      if (net.down)
        return Promise.reject(
          new Error('Failed to complete negotiation with the server: TypeError: Failed to fetch'),
        );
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
      if (method === 'JoinSession')
        return hubError(method, 'Joining as controller requires the controller token.');
      if (method !== 'JoinAsController') return Promise.resolve(undefined);
      this.joins.push([code, token]);
      if (net.dropsJoins) {
        return Promise.reject(
          new Error('Invocation canceled due to the underlying connection being closed.'),
        );
      }
      const session = sessions.get(code);
      if (!session) return hubError(method, 'Session not found or expired.');
      if (session.token !== token) return hubError(method, 'Invalid controller token.');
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
  return {
    sessions,
    net,
    connections,
    FakeBuilder,
    last: () => connections[connections.length - 1],
  };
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
    hub.net.down = false;
    hub.net.dropsJoins = false;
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
        sessionStorage.setItem('lumessa:controllerSession', JSON.stringify(SESSION));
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

  it.each([
    [
      'the server is unreachable on page refresh',
      async () => {
        hub.net.down = true;
        sessionStorage.setItem('lumessa:controllerSession', JSON.stringify(SESSION));
        const { control } = loadPage();
        await vi.waitFor(() => expect(control.status()).toBe('disconnected'));
        return control;
      },
    ],
    [
      'the connection drops mid-join on page refresh',
      async () => {
        hub.net.dropsJoins = true;
        sessionStorage.setItem('lumessa:controllerSession', JSON.stringify(SESSION));
        const { control } = loadPage();
        await vi.waitFor(() => expect(hub.last()?.joins.length).toBe(1));
        return control;
      },
    ],
    [
      'the connection drops mid-join on reconnect',
      async () => {
        const control = await startSession();
        hub.net.dropsJoins = true;
        await hub.last().reconnected!();
        return control;
      },
    ],
  ])('when %s, the tab keeps its session for the next page load', async (_when, fail) => {
    hub.sessions.set(SESSION.code, { token: SESSION.controllerToken });

    const control = await fail();

    expect(control.status()).toBe('disconnected');
    expect(control.session()).toEqual(SESSION);
    expect(JSON.parse(sessionStorage.getItem('lumessa:controllerSession')!)).toEqual(SESSION);

    // The network is back: the next page load rejoins as controller.
    hub.net.down = hub.net.dropsJoins = false;
    const { control: next } = loadPage();
    await vi.waitFor(() => expect(next.status()).toBe('connected'));
    expect(next.session()).toEqual(SESSION);
  });
});
