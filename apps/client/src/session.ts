import { ClientConnection, type ClientHandlers } from './connection';

/** The last session code we joined, so a page refresh can re-attempt it. */
const LAST_CODE_KEY = 'lumessa:lastCode';

export interface SessionHandlers extends ClientHandlers {
  /** A join attempt is starting with this (normalised) code. */
  onJoining?: (code: string) => void;
  /** A join attempt failed; `message` says why. */
  onJoinFailed: (message: string) => void;
}

function rememberCode(code: string): void {
  try {
    sessionStorage.setItem(LAST_CODE_KEY, code);
  } catch {
    /* storage may be unavailable (private mode) — refresh just won't auto-rejoin */
  }
}

function forgetCode(): void {
  try {
    sessionStorage.removeItem(LAST_CODE_KEY);
  } catch {
    /* ignore */
  }
}

function rememberedCode(): string | null {
  try {
    return sessionStorage.getItem(LAST_CODE_KEY);
  } catch {
    return null;
  }
}

/**
 * The headset client's session: joins by code over the hub connection and
 * remembers the joined code in `sessionStorage`, so a page refresh re-attempts
 * the same session (the client's escape hatch). The code is forgotten when the
 * session ends.
 */
export class ClientSession {
  private readonly connection: ClientConnection;

  constructor(
    apiBase: string,
    private readonly handlers: SessionHandlers,
  ) {
    this.connection = new ClientConnection(apiBase, {
      ...handlers,
      onSessionEnded: (reason) => {
        forgetCode(); // the session is gone — a refresh shouldn't try to rejoin it
        handlers.onSessionEnded?.(reason);
      },
    });
  }

  /** Join the session `code` (trimmed, upper-cased); remembered only once joined. */
  async connect(code: string): Promise<void> {
    const normalized = code.trim().toUpperCase();
    if (!normalized) return;
    this.handlers.onJoining?.(normalized);
    try {
      await this.connection.join(normalized);
      rememberCode(normalized); // so a page refresh re-attempts this session
    } catch (err) {
      this.handlers.onJoinFailed((err as Error)?.message ?? 'unknown error');
    }
  }

  /**
   * Auto-join on load: a `?code=` URL (e.g. from a scanned QR) wins; otherwise
   * fall back to the last code we joined, so a page refresh reconnects.
   */
  async autoJoin(): Promise<void> {
    const urlCode = new URLSearchParams(window.location.search).get('code');
    const code = urlCode ?? rememberedCode();
    if (code) await this.connect(code);
  }

  /** Echo-back: confirm to the controller that the state stamped `ts` rendered. */
  ackRendered(ts?: number): void {
    this.connection.ackRendered(ts);
  }
}
