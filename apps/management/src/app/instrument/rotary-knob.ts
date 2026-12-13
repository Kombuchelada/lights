import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { LIMITS } from '@lumessa/protocol';

const MAX = LIMITS.rotationDeg.max;

/**
 * A knurled rotary knob for an angle in degrees (0–360). Drag around it, or use
 * the arrow keys: 1° a press, 15° with Shift. Exposed as an ARIA slider.
 */
@Component({
  selector: 'app-rotary-knob',
  template: `
    <div
      class="knob"
      role="slider"
      tabindex="0"
      [attr.aria-label]="label()"
      aria-valuemin="0"
      [attr.aria-valuemax]="max"
      [attr.aria-valuenow]="value()"
      [attr.aria-valuetext]="value() + ' degrees'"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="dragging = false"
      (pointercancel)="dragging = false"
      (keydown)="onKey($event)"
    >
      <i [style.transform]="'rotate(' + value() + 'deg)'"></i>
    </div>
  `,
  styles: `
    :host {
      display: inline-block;
    }

    .knob {
      position: relative;
      width: 64px;
      height: 64px;
      border-radius: 50%;
      background: repeating-conic-gradient(var(--knurl-a) 0 4deg, var(--knurl-b) 4deg 8deg);
      box-shadow:
        0 3px 0 rgb(0 0 0 / 55%),
        0 5px 8px rgb(0 0 0 / 30%);
      cursor: grab;
      touch-action: none;
    }

    .knob::before {
      content: '';
      position: absolute;
      inset: 8px;
      border-radius: 50%;
      background: radial-gradient(circle at 40% 35%, var(--knob-face-a), var(--knob-face-b) 70%);
    }

    /* The pointer line, white on the dark face in either theme. */
    i {
      position: absolute;
      top: 9px;
      left: 50%;
      width: 3px;
      height: 16px;
      margin-left: -1.5px;
      border-radius: 2px;
      background: var(--oled-text);
      transform-origin: 50% 23px;
    }

    .knob:focus-visible {
      outline: none;
      box-shadow:
        0 0 0 3px var(--enamel),
        0 0 0 6px var(--signal),
        0 0 0 8px var(--ink);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RotaryKnob {
  readonly value = input.required<number>();
  readonly label = input.required<string>();
  readonly valueChange = output<number>();

  protected readonly max = MAX;
  protected dragging = false;

  protected onPointerDown(e: PointerEvent): void {
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture?.(e.pointerId);
    el.focus();
    this.dragging = true;
    this.emitAngle(e);
  }

  protected onPointerMove(e: PointerEvent): void {
    if (this.dragging) this.emitAngle(e);
  }

  protected onKey(e: KeyboardEvent): void {
    const step = e.shiftKey ? 15 : 1;
    const delta: Record<string, number> = {
      ArrowRight: step,
      ArrowUp: step,
      ArrowLeft: -step,
      ArrowDown: -step,
    };
    if (!(e.key in delta)) return;
    e.preventDefault();
    this.emit(this.value() + delta[e.key]);
  }

  /** Angle of the pointer around the knob's center, clockwise from 12 o'clock. */
  private emitAngle(e: PointerEvent): void {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    this.emit((Math.atan2(dx, -dy) * 180) / Math.PI);
  }

  private emit(deg: number): void {
    this.valueChange.emit(((Math.round(deg) % MAX) + MAX) % MAX);
  }
}
