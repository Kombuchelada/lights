import { Injectable, effect, signal } from '@angular/core';

/**
 * The controller's visual look. `instrument` is the current design; `classic`
 * is the original one, kept selectable while operators get used to the change.
 */
export type Look = 'instrument' | 'classic';

const LOOK_KEY = 'lumessa.look';
const NOTICE_KEY = 'lumessa.lookNotice';

/**
 * Persisted look choice, plus whether this browser has dismissed the one-time
 * notice that announces the instrument look. Reflects the look onto
 * `<html data-look>` so the look-scoped tokens in `styles.scss` apply.
 * Choices are written to `localStorage` as they are made, so they hold even if
 * the page closes right after.
 */
@Injectable({ providedIn: 'root' })
export class LookService {
  readonly look = signal<Look>(this.loadLook());

  /** True until the operator dismisses the new-look notice in this browser. */
  readonly noticeOpen = signal<boolean>(this.load(NOTICE_KEY) !== 'seen');

  constructor() {
    effect(() => {
      if (typeof document !== 'undefined') document.documentElement.dataset['look'] = this.look();
    });
  }

  /** Pick a look. Choosing one means the operator has found the switch, so the notice closes. */
  set(look: Look): void {
    this.look.set(look);
    this.persist(LOOK_KEY, look);
    if (this.noticeOpen()) this.dismissNotice();
  }

  /** Close the new-look notice for good in this browser. */
  dismissNotice(): void {
    this.noticeOpen.set(false);
    this.persist(NOTICE_KEY, 'seen');
  }

  private loadLook(): Look {
    return this.load(LOOK_KEY) === 'classic' ? 'classic' : 'instrument';
  }

  private load(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null; // storage blocked: defaults apply for this page
    }
  }

  private persist(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* storage may be unavailable (private mode); the choice still holds in-session */
    }
  }
}
