// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientSession, type SessionHandlers } from './session';

/**
 * A fake hub at the SignalR boundary: every `HubConnectionBuilder.build()` gets
 * one, and it answers `JoinSession` like the server — rejecting unknown codes.
 */
const hub = vi.hoisted(() => {
  class FakeHubConnection {
    state = 'Disconnected';
    readonly invocations: unknown[][] = [];
    private readonly events = new Map<string, (...args: unknown[]) => void>();
    async start(): Promise<void> {
      this.state = 'Connected';
    }
    on(event: string, handler: (...args: unknown[]) => void): void {
      this.events.set(event, handler);
    }
    onreconnecting(): void {}
    onreconnected(): void {}
    onclose(): void {}
    async invoke(method: string, ...args: unknown[]): Promise<void> {
      this.invocations.push([method, ...args]);
      if (method === 'JoinSession' && !hub.liveCodes.has(args[0] as string)) {
        throw new Error('Session not found or expired.');
      }
    }
    /** The server pushing an event to this connection. */
    emit(event: string, ...args: unknown[]): void {
      this.events.get(event)?.(...args);
    }
  }
  return {
    connections: [] as FakeHubConnection[],
    liveCodes: new Set<string>(),
    FakeHubConnection,
  };
});

vi.mock('@microsoft/signalr', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@microsoft/signalr')>();
  class HubConnectionBuilder {
    withUrl() {
      return this;
    }
    withAutomaticReconnect() {
      return this;
    }
    configureLogging() {
      return this;
    }
    build() {
      const conn = new hub.FakeHubConnection();
      hub.connections.push(conn);
      return conn;
    }
  }
  return { ...actual, HubConnectionBuilder };
});

function handlers(): SessionHandlers {
  return {
    onState: vi.fn(),
    onStatus: vi.fn(),
    onJoining: vi.fn(),
    onJoinFailed: vi.fn(),
    onSessionEnded: vi.fn(),
  };
}

/** A page load: open the client at `url` and let it auto-join. */
async function loadPage(url: string, h = handlers()) {
  history.replaceState(null, '', url);
  const session = new ClientSession('', h);
  await session.autoJoin();
  return { session, h, conn: hub.connections.at(-1)! };
}

const joins = (conn: { invocations: unknown[][] }) =>
  conn.invocations.filter(([m]) => m === 'JoinSession');

beforeEach(() => {
  hub.connections.length = 0;
  hub.liveCodes = new Set(['ABC123', 'XYZ789']);
});

afterEach(() => sessionStorage.clear());

describe('ClientSession — reconnect on refresh', () => {
  it('auto-joins a ?code= URL as a client', async () => {
    const { conn, h } = await loadPage('/?code=abc123');
    expect(joins(conn)).toEqual([['JoinSession', 'ABC123', 'client']]);
    expect(h.onJoining).toHaveBeenCalledWith('ABC123');
  });

  it('rejoins a code entered by hand after a page refresh', async () => {
    const first = await loadPage('/');
    expect(first.conn.invocations).toEqual([]);
    await first.session.connect(' xyz789 ');

    const { conn, h } = await loadPage('/');
    expect(joins(conn)).toEqual([['JoinSession', 'XYZ789', 'client']]);
    expect(h.onJoining).toHaveBeenCalledWith('XYZ789');
  });

  it('prefers ?code= over the remembered code', async () => {
    await loadPage('/?code=ABC123');
    const { conn } = await loadPage('/?code=XYZ789');
    expect(joins(conn)).toEqual([['JoinSession', 'XYZ789', 'client']]);
  });

  it('remembers a code only after the join succeeds', async () => {
    await loadPage('/?code=ABC123');
    const failed = await loadPage('/?code=NOPE00');
    expect(failed.h.onJoinFailed).toHaveBeenCalledWith('Session not found or expired.');

    const { conn } = await loadPage('/');
    expect(joins(conn)).toEqual([['JoinSession', 'ABC123', 'client']]);
  });

  it('forgets the code when the session ends', async () => {
    const first = await loadPage('/?code=ABC123');
    first.conn.emit('SessionEnded', 'expired');
    expect(first.h.onSessionEnded).toHaveBeenCalledWith('expired');

    const { conn } = await loadPage('/');
    expect(conn.invocations).toEqual([]);
  });
});
