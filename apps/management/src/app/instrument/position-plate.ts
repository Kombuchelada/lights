import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * A square stage plate with graduated edges and a crosshair mark: drag to place
 * the light. Pointer-only and hidden from assistive tech — the Across and Down
 * sliders beside it carry the same values for keyboard and screen readers.
 */
@Component({
  selector: 'app-position-plate',
  host: { 'aria-hidden': 'true' },
  template: `
    <div
      class="plate"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="dragging = false"
      (pointercancel)="dragging = false"
    >
      <span class="mark" [style.left.%]="x() * 100" [style.top.%]="y() * 100"></span>
    </div>
  `,
  styles: `
    :host {
      display: block;
      flex: none;
      width: 180px;
    }

    .plate {
      position: relative;
      aspect-ratio: 1;
      border: 1px solid var(--ink);
      background-color: var(--plate);
      background-image:
        linear-gradient(var(--rule), var(--rule)), linear-gradient(var(--rule), var(--rule)),
        linear-gradient(to right, var(--ink) 1px, transparent 1px),
        linear-gradient(to bottom, var(--ink) 1px, transparent 1px);
      background-size:
        1px 100%,
        100% 1px,
        calc((100% - 1px) / 10) 6px,
        6px calc((100% - 1px) / 10);
      background-position:
        50% 0,
        0 50%,
        0 0,
        0 0;
      background-repeat: no-repeat, no-repeat, repeat-x, repeat-y;
      cursor: crosshair;
      touch-action: none;
    }

    .mark {
      position: absolute;
      width: 22px;
      height: 22px;
      border: 2px solid var(--ink);
      border-radius: 50%;
      background:
        linear-gradient(var(--ink), var(--ink)) 50% 50% / 1px 100% no-repeat,
        linear-gradient(var(--ink), var(--ink)) 50% 50% / 100% 1px no-repeat;
      transform: translate(-50%, -50%);
      pointer-events: none;
    }

    @media (width <= 600px) {
      :host {
        width: 150px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PositionPlate {
  /** Normalized 0..1, as in `LightState.shape`. */
  readonly x = input.required<number>();
  readonly y = input.required<number>();
  readonly moved = output<{ x: number; y: number }>();

  protected dragging = false;

  protected onPointerDown(e: PointerEvent): void {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    this.dragging = true;
    this.emitAt(e);
  }

  protected onPointerMove(e: PointerEvent): void {
    if (this.dragging) this.emitAt(e);
  }

  private emitAt(e: PointerEvent): void {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (!r.width || !r.height) return;
    const clamp = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 100) / 100;
    this.moved.emit({
      x: clamp((e.clientX - r.left) / r.width),
      y: clamp((e.clientY - r.top) / r.height),
    });
  }
}
