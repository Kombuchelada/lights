import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LookService } from './look.service';
import { ClassicView } from './classic/classic';
import { InstrumentView } from './instrument/instrument';

/** Root: renders the operator's chosen look (see LookService). */
@Component({
  selector: 'app-root',
  imports: [ClassicView, InstrumentView],
  template: `
    @if (look.look() === 'classic') {
      <app-classic />
    } @else {
      <app-instrument />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly look = inject(LookService);
}
