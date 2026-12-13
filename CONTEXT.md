# CONTEXT — Lumessa

Domain glossary for the Lumessa realtime light-control system. Opinionated: when
several words exist for one concept, the canonical term is the heading and the
rejected synonyms are listed under _Avoid_.

## Roles & surfaces

### Operator

The person at the controller who drives the light. Lumessa is a general-purpose
tool and makes no clinical claims, so name the role by what it does, not by a
profession.
_Avoid_: clinician, practitioner, doctor, therapist.

### Participant

The person looking at the client screen (usually wearing the headset). The one
at risk from flicker, and the one who gives photosensitivity consent.
_Avoid_: patient, subject, user.

### Controller

The operator-facing app (`apps/management/`) that drives the light in realtime.
Also the target of the design-system work — future tools, admin, and support
pages will live here.
_Avoid_: management panel, management page, admin, dashboard.

### Client

The headset-phone app (`apps/client/`) that renders the light fullscreen. A
**thin, single-tool renderer** — deliberately austere and **out of scope** for
the design system.
_Avoid_: viewer, display, screen.

## Controller layout

### Look

The controller's whole visual design, chosen per browser under **Look** in the
masthead. **Instrument** (the default) is a light instrument panel with a
spectrum ruler, an eyepiece preview and engraved control regions; **Classic** is
the original card layout, kept as an option for now (ADR 0012). Independent of
the light/dark **theme**. The terms below from _Control card_ to _Sticky preview_
describe the Classic look only.
_Avoid_: skin, mode (collides with render mode), layout.

### New-look notice

The one-time strip under the masthead that announces the Instrument look and
says how to switch back to Classic. Closed for good by **Keep the new look**,
**Switch to classic**, or picking a look.
_Avoid_: banner, popup, toast.

### Control region

An Instrument-look group of related controls under an engraved name (Color,
Light, Position, Stereo, Effects), separated by grooves rather than boxed as
cards.
_Avoid_: card (that is the Classic look), panel, section.

### Control card

A bordered panel grouping one set of related controls. The cards are **Color**,
**Light**, **Position**, **Stereo / VR**, **Flicker**, **A/B background**, and
**Sweep (KITT)**.
_Avoid_: panel, section, tile, widget.

### Card grid

The multi-column arrangement of control cards shown automatically on wide
screens. Packs cards by content height (masonry-style, via CSS multi-column)
rather than aligning rows. Below the breakpoint the cards fall back to a single
column. Distinct from the per-eye targeting **grid** inside the Stereo card.
_Avoid_: layout, columns view, masonry mode.

### Compact view

A user-toggled, persisted display density that tightens padding/margins,
replaces text labels with icons where one fits (full text kept in
`title`/`aria-label`), and hides convenience hints — never safety warnings.
Independent of the card grid.
_Avoid_: dense mode, mini mode, condensed.

### Collapsed summary

What a collapsed control card shows in its header: the title plus a live readout
of the card's key state (Color → swatch, Light → %, Position → x,y, Stereo →
mode, Flicker/A·B/Sweep → Hz). Lets the operator monitor state without expanding
the card.
_Avoid_: preview, accordion header, peek.

### Sticky preview

The live preview mirror pinned in view while the card grid scrolls, so realtime
feedback is always visible on wide screens.
_Avoid_: floating preview, mini-map.

## Safety

### Terms of use

The click-through the operator accepts on the controller before starting a
session (`apps/management/src/app/terms.ts`). Remembered per browser until
`TERMS_VERSION` changes. Distinct from photosensitivity consent, which the
participant gives at the client.
_Avoid_: EULA, disclaimer screen.

### Flicker warning

The photosensitive-seizure caution/high-risk notices shown for non-zero flicker
or A/B alternation. A safety element: rendered at full prominence
regardless of compact view or collapse state — never hidden or reduced to an
icon.
_Avoid_: flicker hint, flashing note.

## Styling / design system

### Design tokens

Named CSS custom properties that encode the design language (color, spacing,
radius, type scale), defined in `apps/management/src/styles.scss`. Color tokens
are themed via `html[data-theme]`; spacing/radius/type are theme-independent.
Controller styles consume them via `var(--…)` rather than hardcoding values.
_Avoid_: variables (too generic), theme vars.

### Consistency

The primary goal driving the design-system work: future controller pages should
share one visual language. The concern is **cross-page visual consistency**, NOT
agent familiarity with a CSS framework — so the chosen path must _enforce_ a
scale, not merely make CSS easier to write.
_Avoid_: conflating with "agent legibility".

### Token enforcement

The mechanism that keeps the design system from drifting: a stylelint rule
(`stylelint-declaration-strict-value`) that flags raw values where a token
exists, paired with the human-readable `docs/design-system.md`. Adopted
**phased** — color enforcement first, then radius, spacing, and type each
tokenized + adopted before its rule is tightened, so CI never becomes a wall of
red. Runs in the CI `management` job ("Controller (lint + test + build)"); with
Railway's Wait for CI on, a red run skips that commit's deploy.
_Avoid_: "the linter" (ambiguous — Angular/TS also lint).

### Component patterns

Reusable controller UI primitives. The Classic look's (`.card`, `.field`,
`.seg-btn`, `.swatch`, `.hint`, `.step-btn`…) live inside its component styles,
so a new page cannot reuse them; the Instrument look's (`.key`, `.seg`, `.oled`,
`.engr`, `.hint`, `.vern`…) are global, in `src/styles/_instrument.scss`. Making them shareable is future
design-system work and is **separate from tokens** — tokens fix values,
component patterns fix structure.
_Avoid_: components (collides with Angular `@Component`).
