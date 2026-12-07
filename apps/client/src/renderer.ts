import {
  defaultLightState,
  sanitizeLightState,
  eyeGridOffset,
  isEyeBitSet,
  EYE_GRID_CELLS,
  type LightState,
} from '@lumessa/protocol';
import { frameAt, type Frame } from './frame';

/** Whether two frames paint the same pixels (for the same state). */
function sameFrame(a: Frame, b: Frame): boolean {
  return (
    a.lightOn === b.lightOn &&
    a.background === b.background &&
    a.center.x === b.center.x &&
    a.center.y === b.center.y
  );
}

/**
 * Pure-black canvas renderer. Draws the light as a filled circle whose alpha is
 * the brightness. Flicker is animated locally with requestAnimationFrame from the
 * state's `flickerHz` — we never receive one message per flash. What each frame
 * shows comes from `frameAt` (a pure function of state, consent, reduced motion
 * and the rAF clock); a frame is redrawn only when it differs from the last one
 * or the state changed, to spare battery in a headset.
 *
 * v2 adds two things, both still rendered locally from state:
 *  - **Stereo (dual-pane)** modes split the canvas into left/right panes and draw
 *    a dot at each lit cell of the per-eye 13-cell clock grid (with aperture =
 *    dot size, eye-distance = pane offset, and per-eye rotation of the pattern).
 *  - **A/B background** alternates the backdrop between black and a second color;
 *    like flicker, any alternation is gated behind the photosensitivity consent.
 *  - **KITT sweep** oscillates the light's position back and forth (movement, not
 *    a flash), animated locally and paused when the viewer prefers reduced motion.
 */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private state: LightState = sanitizeLightState(defaultLightState());
  private flickerConsented = false;

  /** Honour the OS "reduce motion" setting by holding the sweep still. */
  private reducedMotion =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  private dirty = true;
  /** The last frame drawn, so an unchanged frame isn't redrawn. */
  private shown: Frame | null = null;
  private rafId = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D canvas is not supported in this browser.');
    this.ctx = ctx;
    this.resize();
    window.addEventListener('resize', this.resize);
    this.loop = this.loop.bind(this);
    this.rafId = requestAnimationFrame(this.loop);
  }

  /** Replace the rendered state — the server sends the full state on each update. */
  setState(next: LightState): void {
    this.state = sanitizeLightState(next);
    this.dirty = true;
  }

  /** When false (the default), the render stays steady regardless of flickerHz / A/B. */
  setFlickerConsent(consented: boolean): void {
    this.flickerConsented = consented;
    this.dirty = true;
  }

  /** Whether the current state would flash (flicker or alternating A/B) — used to prompt for consent. */
  get wantsFlicker(): boolean {
    return this.state.flickerHz > 0 || (this.state.background?.hz ?? 0) > 0;
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.resize);
  }

  private readonly resize = (): void => {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.dirty = true;
  };

  private loop(now: number): void {
    const frame = frameAt(
      this.state,
      { flickerConsent: this.flickerConsented, reducedMotion: this.reducedMotion },
      now,
    );
    if (this.dirty || !this.shown || !sameFrame(frame, this.shown)) {
      this.draw(frame);
      this.shown = frame;
      this.dirty = false;
    }

    this.rafId = requestAnimationFrame(this.loop);
  }

  private draw(frame: Frame): void {
    const { ctx, canvas } = this;
    const s = this.state;
    const w = canvas.width;
    const h = canvas.height;
    const bg = frame.background;

    ctx.globalAlpha = 1;
    ctx.fillStyle = bg ? `rgb(${bg.r}, ${bg.g}, ${bg.b})` : '#000';
    ctx.fillRect(0, 0, w, h);

    if (!frame.lightOn || s.brightness <= 0) return;

    const { center } = frame;

    if ((s.mode ?? 'mono') === 'mono') {
      const radiusPx = s.shape.radius * (Math.min(w, h) / 2);
      this.drawDot(center.x * w, center.y * h, radiusPx);
    } else {
      this.drawStereo(w, h, center);
    }
  }

  /** Dual-pane render: left/right halves, each showing its eye's lit grid dots. */
  private drawStereo(w: number, h: number, center: { x: number; y: number }): void {
    const s = this.state;
    const paneW = w / 2;
    const shorter = Math.min(paneW, h);
    const ring = s.shape.radius * (shorter / 2);
    const dotR = (s.aperture ?? 0.12) * (shorter / 2);
    if (dotR <= 0) return;

    const edist = (s.eyeDistance ?? 0) * (paneW / 2);
    const offX = (center.x - 0.5) * paneW;
    const offY = (center.y - 0.5) * h;
    const cy = h / 2 + offY;

    // Left pane shifts left, right pane right (positive eye-distance = divergence).
    this.drawPane(
      0 + paneW / 2 + offX - edist,
      cy,
      ring,
      dotR,
      s.left?.positions ?? 0,
      s.left?.rotationDeg ?? 0,
    );
    this.drawPane(
      paneW + paneW / 2 + offX + edist,
      cy,
      ring,
      dotR,
      s.right?.positions ?? 0,
      s.right?.rotationDeg ?? 0,
    );
  }

  private drawPane(
    cx: number,
    cy: number,
    ring: number,
    dotR: number,
    positions: number,
    rotationDeg: number,
  ): void {
    if (positions === 0) return;
    for (let i = 0; i < EYE_GRID_CELLS; i++) {
      if (!isEyeBitSet(positions, i)) continue;
      const { dx, dy } = eyeGridOffset(i, ring, rotationDeg);
      this.drawDot(cx + dx, cy + dy, dotR);
    }
  }

  /** Filled circle in the current color, brightness as alpha. */
  private drawDot(cx: number, cy: number, r: number): void {
    if (r <= 0) return;
    const { ctx } = this;
    const s = this.state;
    ctx.globalAlpha = s.brightness;
    ctx.fillStyle = `rgb(${s.color.r}, ${s.color.g}, ${s.color.b})`;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}
