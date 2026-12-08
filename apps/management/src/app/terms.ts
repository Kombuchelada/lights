/**
 * The terms of use an operator accepts before starting a session (click-through).
 *
 * Bump {@link TERMS_VERSION} whenever {@link TERMS} changes in substance: a
 * browser that accepted an older version is asked to accept again.
 *
 * Draft wording, not yet reviewed by a lawyer.
 */
export const TERMS_VERSION = '2026-12-08.2';

export interface TermsSection {
  heading: string;
  body: string;
}

export const TERMS: readonly TermsSection[] = [
  {
    heading: 'Not a medical device',
    body:
      'Lumessa is a general-purpose tool for showing colored light on a screen. It is not a ' +
      'medical device, has not been cleared or approved by the FDA or any other regulator, and ' +
      'is not intended to diagnose, treat, cure, mitigate, or prevent any disease or condition. ' +
      'It makes no health or clinical claims.',
  },
  {
    heading: 'Seizure and safety risk',
    body:
      'Flashing light and alternating backgrounds can trigger seizures in people with ' +
      'photosensitive epilepsy, including people with no history of seizures. Do not use ' +
      'flicker or alternation with anyone who has had a seizure or epilepsy. Stop immediately ' +
      'if the person viewing the screen reports dizziness, altered vision, eye or muscle ' +
      'twitching, disorientation, or any discomfort. Headset use can also cause eye strain or ' +
      'nausea.',
  },
  {
    heading: 'Your responsibility',
    body:
      'You are solely responsible for how you use Lumessa, including deciding whether it is ' +
      'appropriate for the person viewing the screen, obtaining any consent that person must ' +
      'give, and supervising them throughout the session.',
  },
  {
    heading: 'No accuracy guarantee',
    body:
      'Color, wavelength, brightness, position, and timing are approximate. What a screen ' +
      'actually shows depends on the device, its display, and its settings, and a session can ' +
      'lag or disconnect. Do not rely on Lumessa where precision matters.',
  },
  {
    heading: 'No personal or health information',
    body:
      'Lumessa does not ask for or keep personal or health information, and sessions are ' +
      'temporary. Do not send any through it. To see how much it is used, Lumessa counts page ' +
      'visits and sessions anonymously with GoatCounter, without cookies.',
  },
  {
    heading: 'Provided as is',
    body:
      'Lumessa is provided "as is" and "as available", without warranties of any kind, express ' +
      'or implied, including merchantability, fitness for a particular purpose, and ' +
      'non-infringement. To the fullest extent the law allows, its author is not liable for any ' +
      'injury, loss, or damage, direct or indirect, arising from its use or inability to use it.',
  },
  {
    heading: 'Changes',
    body: 'These terms may change. You will be asked to accept the new version before your next session.',
  },
];
