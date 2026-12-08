# How I built Lumessa

I built Lumessa with AI coding agents. They wrote nearly all of the code, tests
and docs in this repo. I decided what to build, set the constraints, checked the
result on real devices, and decided what shipped. This page covers what I owned,
how the agent work is set up, and three examples from the history, including
one where an agent's work was wrong and I didn't notice for months.

Lumessa is not a medical device. Nothing here is a claim about what the stimulus
does for anyone.

## What I owned

- **Product and safety decisions.** What the stimulus is (color, position,
  stereo, flicker, an alternating background, a sweep) and what it must never do
  without the viewer's consent. Flashing renders only after the person wearing
  the headset agrees on the device
  ([ADR 0009](adr/0009-photosensitivity-consent-gate.md)), the server clamps every
  rate ([ADR 0004](adr/0004-server-authoritative-state.md)), and the controller
  warns on the 15–25 Hz band. The README's photosensitivity warning and "not a
  medical device" line are mine too.
- **Protocol design.** The controller sends declarative state, never per-frame
  commands, and the client times flicker, the background and the sweep itself
  ([ADR 0005](adr/0005-declarative-state-client-timed-stimuli.md)). The protocol
  grows additively: v2 is a strict superset of v1
  ([ADR 0006](adr/0006-additive-protocol-versioning.md)). The stereo renderer
  uses two panes and a 13-point clock grid
  ([ADR 0007](adr/0007-dual-pane-stereo-clock-grid.md)). Agents wrote both the
  C# and TypeScript sides; the shape of the contract was my call.
- **Real-device testing.** I ran the end-to-end pass on a phone myself (the
  result log in [testing.md](testing.md#result-log), commit
  [`aff53f5`](https://github.com/Kombuchelada/lights/commit/aff53f5)). Agents
  can build and unit-test the renderer; they can't put a phone in a headset and
  look at it.
- **Review and acceptance.** I write or approve each piece of work's acceptance
  criteria before an agent starts. I accept or send back what comes out, and it
  reaches `main` only when I say so.
- **Deployment.** The Railway project, the domains and Namecheap DNS records, the
  Auth0 tenant while it existed, and when `main` goes live
  ([deployment.md](deployment.md),
  [ADR 0001](adr/0001-hosting-on-railway.md)).

## How the agent work is set up

The repo is the agents' memory. A new agent session knows only what it's
given, so the repo has to say what matters:

- [`AGENTS.md`](../AGENTS.md) is the agent guide: layout, the commands that must
  pass, conventions, and gotchas. When an agent gets something wrong in a way
  that could happen again, I add a line there. "Test the copy that runs"
  (below) is one of those lines.
- [`CONTEXT.md`](../CONTEXT.md) is the glossary, so agents and I use the same
  words for the same things.
- The [ADRs](adr/) record why the design is the way it is, so an agent doesn't
  "simplify" away a decision it can't see the reason for.

Guardrails in the code catch what a review might miss. The server sanitizes every
state it stores or relays, whatever the controller sent. Stylelint enforces the
controller's design tokens
([ADR 0002](adr/0002-css-design-system-over-framework.md)), and a pre-commit
hook fixes formatting before it reaches CI. In web agent sessions, a SessionStart
hook fast-forwards the session's branch to `main`, so none starts from stale code
([`8b0acc1`](https://github.com/Kombuchelada/lights/commit/8b0acc1)).

For anything bigger than a small fix, I use a tasking workflow I keep in my
agent skills (outside this repo). It builds on Matt Pocock's open-source agent
skills for implementing a spec, test-first development and code review:

1. **Spec issue.** I state the request in my own words. The issue adds what's
   wrong, acceptance criteria a reviewer can check, and the testing decisions:
   which contracts change and what test proves each. Agents can't ask me
   questions mid-run, so these are settled up front.
2. **Tickets.** An orchestrator agent splits the spec into sub-issues, with
   blocking edges where one ticket needs another's output.
3. **Implementers.** Each unblocked ticket goes to its own implementer agent in
   its own git worktree, two at a time. A test has to fail for the reason it
   names before the code that makes it pass is written.
4. **Merge and review.** A merger agent folds each branch into the spec's branch.
   Then a code review checks the diff against the repo's standards and the spec,
   and a separate test review checks every new or changed test. A fixer agent
   handles the findings that are in scope; the rest go into the PR as open
   questions for me.
5. **PR.** The run ends at a PR ready for review. Merging and deploying happen
   only when I ask.

## Example 1: tests that covered code production never ran

_[PR #22](https://github.com/Kombuchelada/lights/pull/22), commit
[`1f37a2c`](https://github.com/Kombuchelada/lights/commit/1f37a2c)._

The first prototype commit
([`7f9e0cf`](https://github.com/Kombuchelada/lights/commit/7f9e0cf)) included a
C# wavelength-to-RGB converter, `Wavelength.cs`, with seven xUnit tests. The
controller converts wavelengths with its own TypeScript `wavelengthToRgb`. Nothing
in production called the C# copy, and the TypeScript copy, the one users see,
had no tests at all. The suite was green from May to December, and I hadn't
caught it in review.

It came out in December, when I had an agent audit the whole suite against a
test-audit checklist I keep: for each test, what contract does it prove, and
what regression would it catch? The audit:

- deleted `Wavelength.cs` and its tests, and two session-store methods nothing
  called, with the test and assertion that covered them;
- added a controller test for `wavelengthToRgb` at 380, 460, 520, 700 and 780 nm,
  through the same handler the wavelength picker uses, with the expected values
  worked out by hand from the published formula;
- proved each new or changed test by breaking the production code it covers
  (for example, gamma 0.8 → 0.9, edge falloff 0.3 → 0.4), watching the test
  fail, and restoring the source byte for byte;
- merged or deleted redundant tests. The server suite went from 27 tests to 18
  and the controller from 11 to 10. Production code lost 54 lines.

An independent reviewer, given only the diff, checked that no contract had lost
its only test and re-derived the RGB values on its own.

What changed in how I work: a passing test proves nothing until you know which
code it runs. "Test the copy that runs" is now a rule in
[`AGENTS.md`](../AGENTS.md): for logic mirrored across C# and TypeScript, the
test goes on the side production executes. The audit also listed what it
couldn't fix in scope, starting with the SignalR hub, which had no tests at all.
That became issue [#25](https://github.com/Kombuchelada/lights/issues/25).

## Example 2: Auth0, built in a day and removed six months later

_[ADR 0003](adr/0003-remove-auth0.md),
[PR #23](https://github.com/Kombuchelada/lights/pull/23)._

On 2026-05-29, the same day as the prototype, agents wrote an Auth0 plan
([`7620a7b`](https://github.com/Kombuchelada/lights/commit/7620a7b)) and built
it: JWT validation on the server, the Angular SDK and login UI, and a custom
login domain that needed the server to accept two token issuers
([`e23907e`](https://github.com/Kombuchelada/lights/commit/e23907e) through
[`0363d95`](https://github.com/Kombuchelada/lights/commit/0363d95)). It worked.

On 2026-06-07 I switched it off with a demo flag so I could show the app without
a login ([`00e5ee0`](https://github.com/Kombuchelada/lights/commit/00e5ee0)).
That broke the controller: the hub still asked Auth0 for a token nobody had, and
the connection failed. It took another fix
([`fcb6223`](https://github.com/Kombuchelada/lights/commit/fcb6223)).
Production ran without auth from then on, while the code, the tenant, a DNS
record and the Railway variables stayed behind.

In December I removed it (PR #23) and wrote down why (ADR 0003): accounts aren't
needed at this stage, and identity will come back with a different approach.

What I took from it: agents make building cheap, so the discipline moves to
deciding what to carry. Auth0 was on the roadmap's deferred SaaS track, and I
pulled it forward. It cost a bug fix when I turned it off, then six months of
carrying code, config and a tenant for a feature production didn't use.

Removing it also made the real access model explicit: the 6-character session
code is the only gate ([ADR 0010](adr/0010-session-code-as-only-gate.md)), and
anyone who had the code could take the controller role. Issue
[#25](https://github.com/Kombuchelada/lights/issues/25) closed that with a
controller token, so the code alone now only gets the client role
([ADR 0011](adr/0011-controller-token.md)).

## Example 3: the current round of work

In December I applied the findings of a portfolio review (done first for
another project) to Lumessa, as four spec issues, each run through the workflow
above:

| Issue                                                   | What it asks for                                                                          | PR                                                    |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| [#25](https://github.com/Kombuchelada/lights/issues/25) | Hub, client and end-to-end tests; only the session's creator can take the controller role | [#44](https://github.com/Kombuchelada/lights/pull/44) |
| [#26](https://github.com/Kombuchelada/lights/issues/26) | Lint and format checks in CI, deploys that wait for green CI, versioned releases          | [#42](https://github.com/Kombuchelada/lights/pull/42) |
| [#27](https://github.com/Kombuchelada/lights/issues/27) | Design records (ADRs 0004–0010), this page, `AGENTS.md`                                   | [#43](https://github.com/Kombuchelada/lights/pull/43) |
| [#28](https://github.com/Kombuchelada/lights/issues/28) | A GitHub Pages site, a blog post, an automatically recorded demo GIF                      | [#45](https://github.com/Kombuchelada/lights/pull/45) |

The specs carry my constraints, not just features. #25 requires every new test
to fail when the behavior it covers is deliberately broken. #28's demo has to
show changes through brightness, size, position and motion, never hue alone,
so colour-blind viewers can follow it, and must not record flicker or anything that flashes
more than three times a second.

#27, the run that produced this page, shows the workflow end to end. The spec
became three sub-issues: [#29](https://github.com/Kombuchelada/lights/issues/29)
(the ADRs), [#30](https://github.com/Kombuchelada/lights/issues/30)
(`AGENTS.md`) and [#31](https://github.com/Kombuchelada/lights/issues/31) (this
page and the README). #31 was blocked by #29 because it links the ADRs, so #29
and #30 ran in parallel in separate worktrees, and #31 started once #29 was
merged. Because these are docs, the proof is different from code: every
relative link has to resolve, every command in `AGENTS.md` has to run, and every
claim has to match the code and the git history.

That last check caught something. The ADR implementer had to cite the code for
each decision, and found the docs claiming more than the code does: three docs
said reduced-motion settings also calm flicker, but the renderer only pauses the
sweep. [ADR 0009](adr/0009-photosensitivity-consent-gate.md) recorded that as a
known gap instead of repeating the claim, and I then decided the question: the
motion and flashing are the stimulus, so the reduced-motion setting now changes
nothing, and the docs say so. It's the same lesson as Example 1:
agents write fluent docs and green tests, and both need checking against what
actually runs.

## What I'd point out

- Agent mistakes look like agent successes. The C# tests passed, and the
  reduced-motion docs read well. What catches them is evidence that doesn't
  depend on the agent's own account: a test watched failing on a deliberate
  break, a reviewer that sees only the diff, a run on a real device.
- Getting the spec right is the work I can't hand off. When the acceptance criteria
  and testing decisions are right, the runs come back close to done. When
  they're vague, the agents fill the gaps with plausible guesses.
- I try to turn each mistake that could recur into a line in `AGENTS.md`, an
  ADR, or a check, so the next session starts with it.
