# 0012 — The instrument look, with the classic look kept as an option

**Status:** accepted (2026-12-13).

## Context

The controller's original styling (dark slate, one blue accent, rounded cards
with soft shadows) read as a generic template rather than a tool with its own
character. Three design directions were mocked up and one was chosen: an
**instrument** face — a light machined-aluminum panel, a graduated 380–780 nm
spectrum ruler, a binocular eyepiece preview, engraved control regions instead
of cards, and small black dot-matrix displays. Operators already know where
everything is in the old layout, so dropping it overnight would cost them.

## Decision

- The instrument look is the default. The original stays selectable as
  **Classic** under **Look** in the masthead of both looks. The choice is kept
  per browser (`lumessa.look` in `localStorage`).
- On a browser's first visit after the change, a notice under the masthead
  says the controller has a new look and how to switch back, with **Switch to
  classic** and **Keep the new look** buttons. Either button, or picking a look,
  closes it for good (`lumessa.lookNotice`). It sits in the page flow so it never
  covers a control.
- Both looks share one implementation of state and actions: `ControllerBase`
  holds every state read and operator action; `InstrumentView` and
  `ClassicView` supply only templates, styles and presentational behavior.
  Choices that must survive a look switch mid-session (color memory, channel and
  rotation locks) live in the root `ControllerUiState` service.
- Instrument tokens are scoped to `html[data-look='instrument']` in
  `styles.scss` (light and dark); its shared primitives (keys, displays,
  graduated sliders) are in `src/styles/_instrument.scss`. Fonts are
  self-hosted from `@fontsource` packages, so loading them sends nothing to a
  third party.
- The chrome encodes state without relying on hue (filled vs hollow, sunk vs
  raised, hatching, words), and only the stimulus carries color; one signal
  orange marks Save, the ruler's index tab and focus. The session code is set in
  a plain face, because the dot-matrix face makes M read as H.

## Consequences

- Removing Classic later means deleting `classic/`, the Look switch, the notice
  and `ViewService` (compact view and card collapse are classic-only).
- Until then, a new control has to be added to both templates.
- The classic-only glossary terms (control card, card grid, compact view,
  collapsed summary, sticky preview) describe the Classic look only.
