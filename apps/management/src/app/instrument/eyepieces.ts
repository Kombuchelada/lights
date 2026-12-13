import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { EYE_GRID_CELLS, eyeGridOffset, type LightState } from '@lumessa/protocol';

interface Dot {
  left: number;
  top: number;
  /** Diameter, percent of the port. */
  size: number;
}

/** Degree-ring graduations every 5°, longer every 10° and 30°. */
const RING_TICKS = Array.from({ length: 72 }, (_, i) => {
  const d = i * 5;
  const len = d % 30 === 0 ? 5 : d % 10 === 0 ? 3.2 : 1.8;
  const a = (-d * Math.PI) / 180;
  return {
    d,
    major: d % 30 === 0,
    x1: 50 + Math.cos(a) * 49,
    y1: 50 + Math.sin(a) * 49,
    x2: 50 + Math.cos(a) * (49 - len),
    y2: 50 + Math.sin(a) * (49 - len),
  };
});

const RING_LABELS = [0, 90, 180].map((d) => {
  const a = (-d * Math.PI) / 180;
  return { d, x: 50 + Math.cos(a) * 38.6, y: 50 + Math.sin(a) * 38.6 + 1.7 };
});

/**
 * The instrument look's live preview: two black eyepiece ports with crosshairs,
 * each inside a 0–180° degree ring whose index shows that eye's rotation. In
 * mono both ports show the single light; in a stereo mode each port shows its
 * eye's pane, using the client renderer's clock-grid geometry. Purely a visual
 * mirror of the controls (`aria-hidden`), like the classic preview.
 */
@Component({
  selector: 'app-eyepieces',
  host: { 'aria-hidden': 'true' },
  template: `
    <div class="binocular">
      <span class="screw l"></span><span class="screw r"></span>
      @for (eye of eyes(); track eye.name) {
        <div class="eyepiece">
          <svg class="ring" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="49" />
            @for (t of ringTicks; track t.d) {
              <line
                [class.major]="t.major"
                [attr.x1]="t.x1"
                [attr.y1]="t.y1"
                [attr.x2]="t.x2"
                [attr.y2]="t.y2"
              />
            }
            @for (l of ringLabels; track l.d) {
              <text [attr.x]="l.x" [attr.y]="l.y">{{ l.d }}</text>
            }
            <path
              class="index"
              d="M43 50 L49.5 47.2 L49.5 52.8 Z"
              [attr.transform]="'rotate(' + -eye.rotation + ' 50 50)'"
            />
          </svg>
          <div class="port">
            @for (d of eye.dots; track $index) {
              <span
                class="dot"
                [style.left.%]="d.left"
                [style.top.%]="d.top"
                [style.width.%]="d.size"
                [style.height.%]="d.size"
                [style.opacity]="state().brightness"
                [style.background]="color()"
              ></span>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .binocular {
      position: relative;
      display: flex;
      justify-content: center;
      gap: 10px;
      padding: 12px 34px;
      border-radius: 120px;
      background:
        repeating-linear-gradient(90deg, rgb(255 255 255 / 25%) 0 1px, transparent 1px 3px),
        var(--plate);
      box-shadow:
        inset 0 1px 0 var(--hi),
        inset 0 -1px 0 var(--rule),
        0 0 0 1px var(--keyside);
    }

    .screw {
      position: absolute;
      top: 50%;
      width: 11px;
      height: 11px;
      margin-top: -5.5px;
      border-radius: 50%;
      background: var(--enamel);
      box-shadow:
        inset 0 0 0 1px var(--keyside),
        inset 0 1px 1px rgb(0 0 0 / 25%);
    }

    .screw::after {
      content: '';
      position: absolute;
      top: 5px;
      left: 2px;
      right: 2px;
      height: 1px;
      background: var(--engrave);
      transform: rotate(var(--turn, 35deg));
    }

    .screw.l {
      left: 15px;
    }

    .screw.r {
      right: 15px;
      --turn: -20deg;
    }

    .eyepiece {
      position: relative;
      width: var(--port-d, 150px);
      aspect-ratio: 1;
    }

    .ring {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      overflow: visible;
    }

    .ring circle {
      fill: none;
      stroke: var(--rule);
      stroke-width: 0.6;
    }

    .ring line {
      stroke: var(--engrave);
      stroke-width: 0.45;
    }

    .ring line.major {
      stroke: var(--ink);
      stroke-width: 0.7;
    }

    .ring text {
      fill: var(--ink);
      font: 700 4.6px var(--font-text);
      text-anchor: middle;
    }

    .ring .index {
      fill: var(--ink);
    }

    .port {
      position: absolute;
      inset: 19%;
      overflow: hidden;
      border-radius: 50%;
      background: var(--oled);
      box-shadow:
        0 0 0 3px var(--ink),
        inset 0 0 18px var(--oled);
    }

    /* Crosshair reticle. */
    .port::before,
    .port::after {
      content: '';
      position: absolute;
      z-index: 1;
      background: rgb(255 255 255 / 22%);
    }

    .port::before {
      top: 0;
      bottom: 0;
      left: 50%;
      width: 1px;
    }

    .port::after {
      top: 50%;
      left: 0;
      right: 0;
      height: 1px;
    }

    .dot {
      position: absolute;
      min-width: 3px;
      min-height: 3px;
      border-radius: 50%;
      transform: translate(-50%, -50%);
    }

    @media (width <= 600px) {
      .binocular {
        padding: 4px 34px;
        border-radius: 80px;
      }

      .screw {
        width: 9px;
        height: 9px;
        margin-top: -4.5px;
      }

      .screw.l {
        left: 12px;
      }

      .screw.r {
        right: 12px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Eyepieces {
  readonly state = input.required<LightState>();
  /** The light's color as a CSS color. */
  readonly color = input.required<string>();

  protected readonly ringTicks = RING_TICKS;
  protected readonly ringLabels = RING_LABELS;

  protected readonly eyes = computed(() => {
    const s = this.state();
    const mode = s.mode ?? 'mono';
    if (mode === 'mono') {
      const mono: Dot[] = [
        { left: s.shape.x * 100, top: s.shape.y * 100, size: s.shape.radius * 100 },
      ];
      return [
        { name: 'left', rotation: 0, dots: mono },
        { name: 'right', rotation: 0, dots: mono },
      ];
    }
    const ring = s.shape.radius * 38;
    const size = (s.aperture ?? 0.12) * 100;
    const shift = (s.eyeDistance ?? 0) * 12;
    const build = (positions: number, rotation: number, dir: number): Dot[] => {
      const dots: Dot[] = [];
      for (let i = 0; i < EYE_GRID_CELLS; i++) {
        if ((positions & (1 << i)) === 0) continue;
        const o = eyeGridOffset(i, ring, rotation);
        dots.push({ left: 50 + dir * shift + o.dx, top: 50 + o.dy, size });
      }
      return dots;
    };
    const left = s.left ?? { positions: 0, rotationDeg: 0 };
    const right = s.right ?? { positions: 0, rotationDeg: 0 };
    return [
      {
        name: 'left',
        rotation: left.rotationDeg,
        dots: build(left.positions, left.rotationDeg, -1),
      },
      {
        name: 'right',
        rotation: right.rotationDeg,
        dots: build(right.positions, right.rotationDeg, 1),
      },
    ];
  });
}
