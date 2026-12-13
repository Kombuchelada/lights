import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { LIMITS, wavelengthToRgb } from '@lumessa/protocol';

const MIN = LIMITS.wavelengthNm.min;
const MAX = LIMITS.wavelengthNm.max;
const SPAN = MAX - MIN;

const toHex = (nm: number): string => {
  const { r, g, b } = wavelengthToRgb(nm);
  return '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('');
};

/** The band's fill: the spectrum sampled every 10 nm through the same nm→RGB the light uses. */
const GRADIENT = `linear-gradient(to right, ${Array.from(
  { length: SPAN / 10 + 1 },
  (_, i) => `${toHex(MIN + i * 10)} ${((i * 10 * 100) / SPAN).toFixed(2)}%`,
).join(', ')})`;

/** Graduations every 10 nm; major (and numbered) every 50 nm. */
const TICKS = Array.from({ length: SPAN / 10 + 1 }, (_, i) => {
  const nm = MIN + i * 10;
  return { nm, pct: ((nm - MIN) / SPAN) * 100, major: nm % 50 === 0, hundred: nm % 100 === 0 };
});

/**
 * The instrument look's hero control: a graduated 380–780 nm spectrum with a
 * draggable cursor and a dot-matrix readout riding above it. Arrow keys move
 * 1 nm, Shift or Page keys 10 nm. When the color was set by RGB instead
 * (`manual`), the cursor turns dashed and the readout says so — the state reads
 * by shape and words, not by the band's hue.
 */
@Component({
  selector: 'app-spectrum-ruler',
  template: `
    <div
      class="scale"
      [class.manual]="manual()"
      role="slider"
      tabindex="0"
      aria-label="Wavelength in nanometers"
      [attr.aria-valuemin]="min"
      [attr.aria-valuemax]="max"
      [attr.aria-valuenow]="nm()"
      [attr.aria-valuetext]="manual() ? 'Manual color, set by red, green and blue' : nm() + ' nm'"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="dragging = false"
      (pointercancel)="dragging = false"
      (keydown)="onKey($event)"
    >
      <div class="riding oled" [style.left]="ridingLeft()" aria-hidden="true">
        <svg viewBox="0 0 22 14"><path d="M1 7c2.5-6 4.5-6 7 0s4.5 6 7 0 4-5 6-2" /></svg>
        @if (manual()) {
          <b class="words">Manual color</b>
        } @else {
          <b class="dotnum">{{ nm() }}</b><span class="unit">nm</span>
        }
      </div>
      <div #band class="band" [style.background]="gradient"></div>
      <div class="ticks" aria-hidden="true">
        @for (t of ticks; track t.nm) {
          <span class="tick" [class.major]="t.major" [style.left.%]="t.pct"></span>
          @if (t.major) {
            <span class="num" [class.fifty]="!t.hundred" [style.left.%]="t.pct">{{ t.nm }}</span>
          }
        }
      </div>
      <div class="cursor" [style.left.%]="pct()" aria-hidden="true"></div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .scale {
      position: relative;
      padding-top: 92px;
      touch-action: none;
      cursor: ew-resize;
      user-select: none;
    }

    .scale:focus-visible {
      box-shadow: none;
      outline: 3px solid var(--ink);
      outline-offset: 6px;
    }

    .band {
      height: 40px;
      border: 1px solid var(--ink);
      border-radius: 4px;
      box-shadow:
        inset 0 0 0 1px rgb(0 0 0 / 25%),
        0 0 0 3px var(--plate),
        0 0 0 4px var(--keyside);
    }

    .ticks {
      position: relative;
      height: 34px;
    }

    .tick {
      position: absolute;
      top: 0;
      width: 1px;
      height: 7px;
      background: var(--rule);
    }

    .tick.major {
      height: 14px;
      background: var(--ink);
    }

    .num {
      position: absolute;
      top: 16px;
      transform: translateX(-50%);
      color: var(--engrave);
      font-size: 0.75rem;
    }

    .cursor {
      position: absolute;
      top: 80px;
      bottom: 20px;
      width: 0;
      pointer-events: none;
    }

    .cursor::before {
      content: '';
      position: absolute;
      top: 0;
      bottom: 0;
      left: -2px;
      width: 5px;
      background: linear-gradient(
        to right,
        var(--plate) 0 2px,
        var(--ink) 2px 3px,
        var(--plate) 3px
      );
      box-shadow: 0 0 0 1px rgb(0 0 0 / 35%);
    }

    /* Index tab: a small keycap-shaped grip above the band. */
    .cursor::after {
      content: '';
      position: absolute;
      top: -12px;
      left: -8px;
      width: 16px;
      height: 13px;
      border: 1.5px solid var(--ink);
      border-radius: 3px 3px 8px 8px;
      background: var(--signal);
    }

    .manual .cursor::before {
      left: 0;
      width: 1px;
      background: repeating-linear-gradient(to bottom, var(--ink) 0 4px, transparent 4px 8px);
      box-shadow: none;
    }

    .manual .cursor::after {
      top: -14px;
      left: -6px;
      width: 12px;
      height: 12px;
      border: 2px solid var(--ink);
      border-radius: 50%;
      background: var(--enamel);
    }

    /* The readout rides the cursor but stays inside the ruler at the ends. */
    .riding {
      position: absolute;
      top: 0;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 12px 7px;
      white-space: nowrap;
      pointer-events: none;
    }

    .riding svg {
      width: 22px;
      height: 14px;
      fill: none;
      stroke: var(--oled-text);
      stroke-width: 1.3;
    }

    .unit {
      align-self: flex-end;
      color: var(--oled-dim);
      font: 900 1rem / 1 var(--font-dot);
    }

    .words {
      padding: 6px 0;
      font: 700 1.1rem / 1 var(--font-display);
    }

    @media (width <= 600px) {
      .scale {
        padding-top: 70px;
      }

      .cursor {
        top: 58px;
      }

      .riding {
        padding: 6px 10px 5px;
      }

      .riding .dotnum {
        font-size: 2rem;
      }

      .num.fifty {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpectrumRuler {
  readonly nm = input.required<number>();
  /** True when the current color came from RGB rather than this ruler. */
  readonly manual = input(false);
  readonly nmChange = output<number>();

  protected readonly min = MIN;
  protected readonly max = MAX;
  protected readonly gradient = GRADIENT;
  protected readonly ticks = TICKS;
  protected dragging = false;
  private readonly band = viewChild.required<ElementRef<HTMLElement>>('band');

  protected pct(): number {
    return ((this.nm() - MIN) / SPAN) * 100;
  }

  /** Follow the cursor, but keep the readout's center far enough in that it never overhangs. */
  protected ridingLeft(): string {
    return `clamp(84px, ${this.pct()}%, calc(100% - 84px))`;
  }

  protected onPointerDown(e: PointerEvent): void {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    this.dragging = true;
    this.emitAt(e.clientX);
  }

  protected onPointerMove(e: PointerEvent): void {
    if (this.dragging) this.emitAt(e.clientX);
  }

  protected onKey(e: KeyboardEvent): void {
    const big = 10;
    const step = e.shiftKey ? big : 1;
    const delta: Record<string, number> = {
      ArrowRight: step,
      ArrowUp: step,
      ArrowLeft: -step,
      ArrowDown: -step,
      PageUp: big,
      PageDown: -big,
    };
    let next: number | undefined;
    if (e.key in delta) next = this.nm() + delta[e.key];
    else if (e.key === 'Home') next = MIN;
    else if (e.key === 'End') next = MAX;
    if (next === undefined) return;
    e.preventDefault();
    this.emit(next);
  }

  private emitAt(clientX: number): void {
    const rect = this.band().nativeElement.getBoundingClientRect();
    if (!rect.width) return;
    this.emit(MIN + ((clientX - rect.left) / rect.width) * SPAN);
  }

  private emit(nm: number): void {
    this.nmChange.emit(Math.max(MIN, Math.min(MAX, Math.round(nm))));
  }
}
