import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LookService } from '../look.service';

/**
 * One-time notice, shown on the first visit after the instrument look became
 * the default: says what changed and how to switch back to the classic look.
 * Either button closes it for good in this browser; so does picking a look in
 * the masthead (LookService.set). Sits in the page flow, so it never covers a control.
 */
@Component({
  selector: 'app-look-notice',
  template: `
    <aside class="notice" role="region" aria-labelledby="look-notice-title">
      <div class="text">
        <h2 id="look-notice-title">The controller has a new look</h2>
        <p>
          Same controls, new layout. To go back to the old design, pick
          <strong>Classic</strong> under <strong>Look</strong> at the top of the page. You can
          switch any time.
        </p>
      </div>
      <div class="actions">
        <button type="button" class="key" (click)="switchToClassic()">Switch to classic</button>
        <button type="button" class="key keep" (click)="look.dismissNotice()">
          Keep the new look
        </button>
      </div>
    </aside>
  `,
  styles: `
    :host {
      display: block;
    }

    /* An in-flow strip under the masthead, beside the Look switch it points to,
       so it never covers a control. */
    .notice {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px 24px;
      padding: 14px 18px;
      border: 2px solid var(--ink);
      border-radius: 6px;
      background: var(--plate);
      color: var(--ink);
    }

    .text {
      flex: 1 1 420px;
    }

    h2 {
      margin: 0 0 4px;
      font: 700 1.0625rem / 1.25 var(--font-display);
    }

    p {
      max-width: 70ch;
      margin: 0;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .keep {
      border-color: var(--ink);
      background: var(--ink);
      color: var(--keycap);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LookNotice {
  protected readonly look = inject(LookService);

  protected switchToClassic(): void {
    this.look.set('classic');
  }
}
