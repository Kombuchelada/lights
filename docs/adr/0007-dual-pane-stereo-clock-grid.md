# 0007 — Dual-pane stereo render with clock-grid targeting

**Status:** accepted (2026-05-29; recorded 2026-12-07)

## Context

The client phone sits in a Cardboard/GearVR-style headset, where each eye sees
one half of the screen. Phase 1 drew one circle across the whole screen, so both
eyes saw the same light. Phase 2 needed a separate target for each eye, several
dots per eye, and a way for the clinician to place them quickly mid-session.

## Decision

- **Two panes.** In any mode other than `mono`, the client splits the canvas
  into left and right halves and draws each eye's dots in its own half.
  `eyeDistance` shifts the panes apart (positive) or together (negative), and
  `shape.x`/`shape.y` offset both pane centers.
- **A fixed clock grid per eye.** Each eye has 13 cells: the center plus the 12
  clock hours on a ring (12 at the top, 3 to the right). `left.positions` and
  `right.positions` are 13-bit masks (bit 0 = center, bit *n* = *n* o'clock), so
  any combination of dots fits in one integer. `shape.radius` sizes the ring,
  `aperture` sizes the dots, and `rotationDeg` turns each eye's pattern.
- **One grid geometry, shared.** `eyeGridOffset` in `@lumessa/protocol` places
  the cells for both the client renderer and the controller's preview.
- **Modes are controller presets.** The renderer only tells `mono` from stereo.
  `vergence`, `align`, `paired` and `manual` differ in what the controller sets
  and how it edits: each mode applies a preset (`align` lights 3, 6, 9 and 12
  o'clock), and `paired` mirrors each grid pick to both eyes.

## Consequences

- Targeting stays small on the wire and simple to sanitize: clamping to
  `0..0x1fff` is the whole check for positions (an oversized mask such as
  `0x2001` becomes `0x1fff`, all 13 dots, rather than having its high bits
  dropped).
- Placement is limited to the 13 cells plus rotation and ring size. A dot
  anywhere else needs a protocol change.
- A new stereo mode that only sets existing fields is a controller change; the
  client needs work only when it must draw something new.
- `mono` still draws the v1 circle, so the stereo work changed nothing for
  existing sessions ([ADR 0006](0006-additive-protocol-versioning.md)).

## Alternatives rejected

- **Free per-dot coordinates.** A list of x/y points per eye is unbounded on the
  wire, harder to clamp, and slower to set by hand than tapping a clock face.
- **A renderer per mode.** It would put controller-side meaning into the client;
  keeping modes as presets keeps the client a thin renderer.
- **A 3D or WebXR scene.** Flat dots on two panes need none of that machinery,
  and the client is a dependency-light canvas app.

## Sources

- Code: [`renderer.ts`](../../apps/client/src/renderer.ts) (`drawStereo`,
  `drawPane`), [`packages/protocol/src/index.ts`](../../packages/protocol/src/index.ts)
  (`EyeField`, `eyeGridOffset`, `EYE_GRID_CELLS`),
  [`app.ts`](../../apps/management/src/app/app.ts) (`MODE_PRESETS`, paired mirroring).
- Docs: [protocol.md § v2 — stimulus depth](../protocol.md#v2--stimulus-depth-phase-2),
  [roadmap.md § Phase 2](../roadmap.md#phase-2--stimulus-depth-).
- History: [`7f9e0cf`](https://github.com/Kombuchelada/lights/commit/7f9e0cf).
  Covered by the maintainer's manual device pass
  ([testing.md](../testing.md)).
