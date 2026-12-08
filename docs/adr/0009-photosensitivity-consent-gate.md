# 0009 — Gate every flash behind consent on the client

**Status:** accepted (2026-05-29; recorded 2026-12-07)

## Context

Flashing light can trigger seizures in people with photosensitive epilepsy, and
two Lumessa stimuli flash: flicker (the light turns on and off) and the A/B
background (the whole screen alternates between black and a color). The person
at risk is the one wearing the headset, not the clinician at the controller.
Lumessa is not a medical device and makes no clinical claims.

## Decision

The **client** decides whether anything flashes, and the default is no.

- The renderer starts with consent off. Without consent it draws any flicker as
  a steady light and any alternating background as a steady color.
- The first time a state arrives with `flickerHz > 0` or `background.hz > 0`, the
  client shows a flashing-light warning with two choices. Focus starts on
  **Keep steady**, and Escape picks it, so the safe answer is the easy one. Only
  **I understand — allow flicker** turns flashing on.
- Consent lives in memory for that page load. The prompt appears at most once per
  load; a reload asks again.
- The `KITT` sweep is movement at 5 Hz at most, not a flash, so it isn't gated.
- The device's reduced-motion setting (`prefers-reduced-motion`) changes no
  stimulus: not the sweep, the flicker or the A/B background. Lumessa's motion
  and flashing are the stimulus itself, deliberately chosen by the operator, so
  a system-wide comfort setting shouldn't silently alter them. Consent is the
  only gate on flashing. (Decided 2026-12-07; before then the client paused the
  sweep under reduced motion.)

Around the gate: the server clamps both flash rates to 60 Hz
([ADR 0004](0004-server-authoritative-state.md)), and the controller warns on
any non-zero rate, with a stronger warning in the 15–25 Hz band
(`FLICKER_HIGH_RISK_BAND_HZ`). Compact view keeps the warnings; a collapsed card
shows the rate with an alert icon in its header.

## Consequences

- Holding the session code is not enough to flash the client; the person at
  the client has to agree on that device. That matters because the code is the
  only gate on the controller role
  ([ADR 0010](0010-session-code-as-only-gate.md)).
- The controller can't tell whether the person at the client consented.
  Echo-back still reports "rendered" for a steady fallback
  ([ADR 0008](0008-echo-back-delivery-confirmation.md)).
- After **Keep steady**, the session doesn't ask again; the person at the
  client reloads the page to change their answer.
- Someone who turned on reduced motion for comfort still sees the sweep and,
  after consenting, the flashing. The client's warning doesn't call out the
  15–25 Hz band (the controller does).

## Alternatives rejected

- **A warning on the controller only.** The clinician isn't the one at risk, and
  anyone with the code can drive the controller role.
- **Consent once, remembered across sessions.** A client device can be passed
  between people; a fresh page load asks again.
- **Refuse flicker on the server.** Flicker is a supported stimulus; the server
  bounds the rate, and the decision to see it belongs to the person at the
  client.

## Sources

- Code: [`main.ts`](../../apps/client/src/main.ts) (`maybePromptConsent`, the
  consent buttons and Escape), [`renderer.ts`](../../apps/client/src/renderer.ts)
  (`setFlickerConsent`, `backgroundCss`, `sweeping`),
  [`index.html`](../../apps/client/index.html) (the warning),
  [`app.html`](../../apps/management/src/app/app.html) (controller warnings).
- Docs: [architecture.md § Safety (flicker)](../architecture.md#6-safety-flicker),
  [protocol.md § Flicker is state, not frames](../protocol.md#flicker-is-state-not-frames),
  [CONTEXT.md § Flicker warning](../../CONTEXT.md#flicker-warning).
- History: flicker gate in
  [`7f9e0cf`](https://github.com/Kombuchelada/lights/commit/7f9e0cf) (A/B under
  the same gate); sweep left outside it in
  [`0921d47`](https://github.com/Kombuchelada/lights/commit/0921d47).
