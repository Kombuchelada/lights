import type { LightState, Rgb } from '@lumessa/protocol';

/** The viewer's side of the render: photosensitivity consent and the OS motion setting. */
export interface ViewerSettings {
  /** Without it, flicker and A/B alternation hold steady. */
  flickerConsent: boolean;
  /** `prefers-reduced-motion`: holds the KITT sweep still. */
  reducedMotion: boolean;
}

/** What one frame shows. */
export interface Frame {
  /** Whether the light is drawn (false in flicker's "off" half-period). */
  lightOn: boolean;
  /** The backdrop color, or `null` for black (no background, or A/B's "off" half-period). */
  background: Rgb | null;
  /** The light's normalised center after the sweep. */
  center: { x: number; y: number };
}

/**
 * Whether a square wave at `hz` is in its first ("on") half-period at `nowMs`.
 * Phase derives from the clock alone, so a dropped frame never shifts it.
 */
function onPhase(hz: number, nowMs: number): boolean {
  return Math.floor((nowMs / 1000) * hz * 2) % 2 === 0;
}

/**
 * The frame to show at `nowMs` (the rAF timestamp). A pure function of its
 * inputs: flicker, A/B alternation and the sweep are all computed from the
 * clock rather than from accumulated toggles.
 */
export function frameAt(state: LightState, viewer: ViewerSettings, nowMs: number): Frame {
  const consent = viewer.flickerConsent;

  // Light on/off flicker.
  const lightOn = !(consent && state.flickerHz > 0) || onPhase(state.flickerHz, nowMs);

  // A/B background alternation (independent rate from the light flicker).
  const bg = state.background;
  let background: Rgb | null = bg ? bg.color : null;
  if (bg && consent && bg.hz > 0 && !onPhase(bg.hz, nowMs)) background = null;

  // KITT sweep: one axis oscillates sinusoidally around the base position.
  let { x, y } = state.shape;
  const sweep = state.sweep;
  if (sweep && sweep.hz > 0 && !viewer.reducedMotion) {
    const offset = sweep.range * Math.sin((nowMs / 1000) * sweep.hz * 2 * Math.PI);
    if (sweep.axis === 'y') y = Math.min(1, Math.max(0, y + offset));
    else x = Math.min(1, Math.max(0, x + offset));
  }

  return { lightOn, background, center: { x, y } };
}
