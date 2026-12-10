# Guide authoring brief (agent input)

OAuth Runway answers one question per provider: **how long until a developer's real
users can connect this app through OAuth, and what stands in the way?** Composio's
toolkit docs already explain how to create an OAuth app. Our guides add what they
lack: the approval path, time, cost, blockers, and the split between what an agent
can do and what the developer must do.

The contract is `src/lib/guide-schema.ts`. One file per app: `data/guides/<slug>.json`,
where `<slug>` and the Composio slug come from `data/apps.json`. Validate with
`npx tsx scripts/validate-guides.ts data/guides/<slug>.json` and fix until it exits 0.

## The two clocks (the core idea)

- `devReady`: minutes from zero to a working client ID that the developer and test
  users can authorize. Almost always minutes.
- `production`: days until **any** user outside the developer's org can connect
  without warnings or user caps. This is where providers differ: none, app review,
  security audit, partner program, paid tier. `days: null` only when there is no
  meaningful bound (partner application with no SLA, invite-only).

Difficulty, from the production path:

| value | meaning |
|---|---|
| `instant` | client ID works for any user; no review at all (e.g. GitHub OAuth App) |
| `self-serve` | forms only (branding, domain, privacy URL); no human review to go live |
| `reviewed` | provider or marketplace review before outside users can install |
| `audited` | review plus a security assessment or paid third-party audit |
| `partner-gated` | useful scopes need a partner program, paid API tier, or business approval |

If an app can go live without a marketplace listing (e.g. Slack unlisted distribution),
rate it by the path to "any user can connect", and put the optional listing review in
`nuances` or `shortcuts`.

## Evidence rules (non-negotiable)

Every step, requirement, blocker, nuance and shortcut carries `evidence`:

- `sourced`: you read it on a page listed in `sources` during this run. Cite `sourceIds`.
  Prefer official docs and policy pages. `retrieved` is today's date (YYYY-MM-DD).
- `tested`: an agent actually did it (opened the console, walked the sign-up form) and
  `attempt.performed` is true with matching `attempt.steps`.
- `inferred`: reasoned from sourced facts; say how in `note`.
- `uncertain`: conflicting or missing information; say what is unknown in `note` and
  add it to `openQuestions`.

Never invent review times, prices or limits. If no official number exists, use forum or
blog reports as `kind: "forum"`/`"blog"` sources, give a range, and mark it `uncertain`
or `inferred`. A guide that admits uncertainty beats a confident wrong one.

## Content rules

- `summary`: two plain sentences. First: verdict with both clocks. Second: the main gate.
- `steps`: 4 to 9, in order, each with `actor`:
  - `agent`: an agent can do it fully (pick scopes, draft privacy policy, check redirect
    URI, fill a form from known values, write the demo-video shot list).
  - `human`: needs the developer (sign in, pay, verify a domain, legal or business docs,
    record a video, accept terms).
  - `both`: the agent prepares, the human submits. Fill `agentCan` and `humanMust`.
- `phases`: the timeline bar, in order, days per phase (setup is usually 0 to 1).
- `scopes`: the 3 to 8 scopes developers ask for most, with tier as the provider names it.
- `requirements`: verified domain, privacy policy, ToS, logo, demo video, business
  verification, paid plan, security assessment: only those that apply, with `when`.
- `blockers`: things that stop a launch (token expiry in test mode, user caps, scope
  changes restarting review, admin consent, rate limits for unreviewed apps).
- `nuances`: things that surprise developers (per-workspace installs, refresh-token
  behaviour, redirect URI exactness, regional data centers, sandbox vs production keys).
- `shortcuts`: legitimate ways to cut the wait (narrower scope, internal-only app, using
  Composio's managed app when `composio.managedOAuth` is true).
- `handoff`: short bullet lists, agent vs human, for the whole journey.
- `cost.level`: `unknown` when you cannot establish whether money is required; otherwise `free` unless money is required (`$` < $100, `$$` hundreds to low
  thousands per year, `$$$` more or enterprise contract).
- Composio's toolkit page `https://docs.composio.dev/toolkits/<lowercase composio slug>.md`
  often has setup steps and the redirect URI `https://backend.composio.dev/api/v1/auth-apps/add`.
  Cite it as `kind: "composio-docs"` when used.
- Plain, specific English. No marketing words ("seamless", "robust", "leverage"). No em dashes.

## Attempts

Batch guides: `attempt.performed` is false unless you actually opened the provider's
developer console. Deep guides: use Playwright (installed in `node_modules`) to walk the
public developer-portal and sign-up flow headlessly until a sign-in, email verification,
CAPTCHA or payment wall. Never sign in, never create accounts with real identities,
never solve CAPTCHAs. Save screenshots to `data/attempts/<slug>/NN-name.png` (served at `/api/attempts/<slug>/NN-name.png`) and record
each step in `attempt.steps`, with the optional `url` set to the page the browser landed on;
`stoppedAt` names the wall. Start from the provider's own registration or console page and
stay on the provider's domains: a sign-in wall on a docs host such as GitHub is not the
provider's registration.

`meta`: `generatedBy` is `agent-batch` (batch) or `hand-reviewed` (deep), `model` is your
model id, `lastChecked` today, `reviewed` true only for deep guides. The UI labels the
tiers by how the guide was made, not by who approved it: `hand-reviewed` is "Deep research +
sandbox attempt", `agent-batch` is "Agent research", `agent-live` is "Generated live".

## Routes, review and evidence

Use immutable route IDs, with at most one marked default. The ID `default`
is reserved for the base guide. Route overrides replace whole fields. Steps
and requirements retain their original positions. Append new slots and use
route filters to select them. Scope selection uses exact names from the
guide's scope catalog. An empty selection requests zero scopes. Cite the
toolkit documentation for any Composio managed or custom scope list.

Set `reviewRequired` on route production overrides. Record the actual trigger
in `submitStepId` and name the decision owner when the trigger is observable.
Use explicit null for a path without a submission event. Live drafts must
include this field even when its value is null. Record conditional and
unbounded setup prerequisites separately from hands-on minutes. If reporting
measured time, cite the run or include its operation and time in the attempt.

Use `production.timing` or phase `timing` to identify the start event and
source IDs. An end-to-end bound needs an applicable first-party estimate
covering the same start and decision. Document conversions from business
days. Keep observed and proxy times in explanatory text, and state whether
an observation completed. Do not add stage durations without evidence that
the stages are required and sequential.

Cite first-party policy for a definitive data-use policy. An uncertain
policy needs a note and open question. Source review contact details from the
provider. Link rejection reasons to base step IDs where applicable. Public
discovery and portal observations use HTTPS and the actual UTC observation
instant. Generation records those observations separately from browser setup.
