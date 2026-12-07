import { describe, expect, it } from 'vitest';
import { sanitizeLightState, type LightState } from '@lumessa/protocol';
import { frameAt } from './frame';

const navy = { r: 0, g: 0, b: 80 };

function state(patch: Partial<LightState>): LightState {
  return sanitizeLightState({ shape: { x: 0.5, y: 0.5, radius: 0.3 }, ...patch });
}

const consented = { flickerConsent: true, reducedMotion: false };
const notConsented = { flickerConsent: false, reducedMotion: false };

describe('frameAt — flicker and A/B background', () => {
  const flashing = state({ flickerHz: 5, background: { color: navy, hz: 2 } });

  // With consent, flicker at 5 Hz (100 ms halves) and A/B at 2 Hz (250 ms
  // halves) each follow their own clock, "on" first from t = 0.
  it.each([
    [50, true, navy],
    [150, false, navy],
    [350, false, null],
    [450, true, null],
    [650, true, navy],
  ])('consented, at %i ms: light on = %s, backdrop = %o', (t, lightOn, background) => {
    const frame = frameAt(flashing, consented, t);
    expect(frame.lightOn).toBe(lightOn);
    expect(frame.background).toEqual(background);
  });

  it.each([
    ['flicker + A/B, not consented', flashing, notConsented, navy],
    ['steady A/B color (hz 0)', state({ background: { color: navy, hz: 0 } }), consented, navy],
    ['no background', state({ flickerHz: 0 }), consented, null],
  ] as const)('%s ⇒ steady light and backdrop', (_label, s, view, background) => {
    for (const t of [50, 150, 350, 450, 650]) {
      expect(frameAt(s, view, t)).toMatchObject({ lightOn: true, background });
    }
  });
});

describe('frameAt — KITT sweep', () => {
  // 1 Hz ⇒ peak +range at 250 ms, back at base at 500 ms, peak −range at 750 ms.
  it.each([
    ['x', 0.5, 0.5, 0, { x: 0.5, y: 0.5 }],
    ['x', 0.5, 0.5, 250, { x: 0.7, y: 0.5 }],
    ['x', 0.5, 0.5, 750, { x: 0.3, y: 0.5 }],
    ['y', 0.5, 0.5, 250, { x: 0.5, y: 0.7 }],
    ['y', 0.5, 0.5, 750, { x: 0.5, y: 0.3 }],
    ['x', 0.9, 0.5, 250, { x: 1, y: 0.5 }], // clamped at the right edge
    ['y', 0.5, 0.1, 750, { x: 0.5, y: 0 }], // clamped at the top edge
  ] as const)('axis %s from (%f, %f) at %i ms ⇒ %o', (axis, x, y, t, expected) => {
    const s = state({ shape: { x, y, radius: 0.3 }, sweep: { hz: 1, axis, range: 0.2 } });
    const { center } = frameAt(s, notConsented, t);
    expect(center.x).toBeCloseTo(expected.x, 9);
    expect(center.y).toBeCloseTo(expected.y, 9);
  });

  it('holds the light at its base position under prefers-reduced-motion', () => {
    const s = state({
      shape: { x: 0.4, y: 0.6, radius: 0.3 },
      sweep: { hz: 1, axis: 'x', range: 0.2 },
    });
    for (const t of [250, 750]) {
      expect(frameAt(s, { flickerConsent: true, reducedMotion: true }, t).center).toEqual({
        x: 0.4,
        y: 0.6,
      });
    }
  });
});
