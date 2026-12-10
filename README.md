# OAuth Runway

**Which OAuth approval do you start first?** Live at [oauth.bhushan.fun](https://oauth.bhushan.fun).

A developer building an agent product wants their users to connect Gmail, Salesforce or Xero. Registering an OAuth app takes minutes. Getting real users past the consent screen can take an afternoon, six weeks and a security audit, or a partner contract, and many providers never publish which. The provider's queue sets the launch date. A developer cannot shorten it; they control only the day they join it and whether the first submission is complete. OAuth Runway tells them both before the build is done.

## What it does

- **Guide workbench (`/g/<slug>`).** One page per app. It opens with route triage: pick what your product actually needs (for Gmail, send only, restricted server access, or internal to your own org) and the gate, steps, requirements and wait change with the route. Each step names who does it (your agent, you, or both), every blocker carries its fix, and claims carry their evidence.
- **Generated artifacts.** The workbench writes the files a submission needs from your app name, domain and redirect URI: a Slack manifest, a Composio auth config, an authorization URL, Google's Limited Use privacy text, a demo video shot list, scope justifications, an email asking the provider for a review date, and handoffs for a teammate or a coding agent. Inputs stay in the browser.
- **Waiting Room.** Review is tracked in three phases: prepare and submit, wait (with the day count and the follow-up date the provider's own range implies), and the outcome. A reply of changes requested or approval is logged with its date, and approval leads to cutover from a test app to your own.
- **Stack planner (`/plan`).** Add the apps your users need. The header says what to do today and names any app whose wait is unknown. "Ship today" lists apps with no review, apps already approved, and apps you can bridge on Composio's managed OAuth app where that is allowed for your route. "Submit first" lists the rest in the order that gets you live soonest. Each app shows its status (ready to start, waiting with a day count, overdue, changes requested, approved) separately from its checklist, so a finished checklist never hides a pending review.
- **Calendar export.** `Download schedule (.ics)` writes follow-up, test expiry, renewal and launch window reminders for every dated app in the plan.
- **Shareable progress.** The plan lives in the URL. A copied link carries checkmarks, submit dates, routes, prep items and review state, and every guide link from the plan keeps them.
- **Live research (`/generate`).** Search or paste any app URL. The run streams four phases: identify the app and check Composio, read docs and policies (each source domain appears as it is read), probe OAuth endpoints and open the developer portal in a headless Chromium until it reaches a sign-in or payment wall, then validate and save the guide at `/g/<slug>`. `?q=` prefills the search and `&run=1` starts it. A saved run can be replayed with `?replay=<slug>`; a replay is labelled "Replay reconstructed from the saved guide" and shows no timings or search counts it cannot know.
- **Live OIDC probing.** Guides record what the provider's public discovery document says (issuer, authorization and token endpoints, PKCE support, scope count) with the date it was read. A missing document is reported as missing, not guessed.
- **Findings (`/findings`).** What the guides have in common: who can start today and who is blocked on a prerequisite, the spread of gates, how many waits are same day, partial or unpublished, AI and model data-use restrictions, what reviewers ask for, the split of work between agent and human, and how much is cited, probed or seen in a browser. Every number is computed from the guide files when the page loads. See [/findings](https://oauth.bhushan.fun/findings) for the current figures.
- **API (`/for-agents`).** Every guide as JSON and Markdown, route aware (`/api/guides/gmail.md?route=send-only`), an `llms.txt` index, and the documented URL state so a coding agent can follow a guide and tick off steps.

## Product decisions

- **A plan, not a library.** A developer does not need to compare providers. They need to know what to submit this week.
- **The route is the question.** The same provider can be same day or a security assessment depending on the scopes. Triage asks what you need before it tells you how long.
- **Unknown is an answer.** When no cited source gives a review time, the guide says so and the plan asks you to request a date. A guessed range looks like data, and people schedule launches from data.
- **Status is not the checklist.** Ticking every step means the submission went out, not that it came back. Review state is tracked on its own.
- **Managed app first, where it is allowed.** Where Composio runs its own OAuth app and your route permits it, your users can connect today, and you register your own app when you need your brand, scopes or limits.
- **The agent stops at sign-in, payment and CAPTCHA, and the stop becomes your step.** The sandbox browser never signs in, pays, accepts terms or solves a CAPTCHA. The page it reached is recorded with a screenshot.
- **One lookup.** A typed name and a pasted URL go through the same resolver: exact host first, then name or alias, then fuzzy, with ambiguous matches returned as a choice. `drive.google.com` resolves to Google Drive, not Gmail.

## How it works

```
src/lib/guide-schema.ts      zod contract for every guide (library, live, API)
src/lib/derive.ts            routes, wait buckets, gate labels, prep kit, plan math, prompts
src/lib/plan-state.ts        plan state and its URL encoding (a, p, k, s, v)
src/lib/config-state.ts      app name, domain and redirect URI kept in the browser
src/lib/artifacts.ts         generated submission files
src/lib/ics.ts               calendar reminders for the plan
src/lib/highlight.ts         code highlighting for artifacts and API samples
src/lib/lookup.ts            one resolver for typed names and pasted URLs
src/lib/findings.ts          the aggregates behind /findings
src/lib/generate/            resolve, research, OAuth probe, browser attempt, synthesis, validate, save
src/lib/llm/                 provider adapters: hosted in production, local options for development
src/components/guide/        the workbench: triage, checklist, artifacts, Waiting Room, evidence
src/components/plan/         the stack planner
src/components/generate/     live research and replay
src/components/findings/     findings tiles, cards and bars
src/components/agents/       code wells for /for-agents
src/components/ui/           shared controls
src/app/api/guides           JSON and Markdown for every guide
src/app/api/generate         POST, streams server-sent events (contract in src/lib/generate/events.ts)
docs/GUIDE_AUTHORING.md      the rules guide research follows (evidence, difficulty, clocks)
data/apps.json               the app list, with Composio slugs and managed OAuth flags
data/guides/*.json           library guides, checked by `npm run validate:guides`
data/generated/*.json        live generated guides
data/attempts/<slug>/*.png   browser attempt screenshots
```

Guides are read from disk on every request, so a guide saved a second ago is already served. `/findings` uses the same derived fields as the guide pages.

Progress links are plain query strings, for example `/plan?a=gmail,slack&k=1&s=2026-12-06`. `a` lists apps, `p` carries per-app progress, `k` is a bitmask of prep items marked ready, `s` is the start date and `v` holds routes and review state. The full format, with a worked example, is on `/for-agents`.

## Run it

```bash
npm install
npm run dev                       # http://localhost:3000
npm run validate:guides           # schema and cross-field checks on every guide
npm test                          # unit tests
npx tsc --noEmit                  # types
npm run lint
npm run build
npx tsx scripts/generate-guide.ts "Pipedrive"   # the live pipeline from the terminal
npx tsx scripts/merge-probes.ts --dry-run       # re-probe public OAuth metadata
```

Environment names: `LLM_PROVIDER`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_EXTRACT_MODEL`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_GENERATE_MOCK`, `CHROMIUM_PATH`. Live research needs a configured provider and a Chromium for the browser attempt. Everything else runs without keys.

## Known limits

- **Batch guides are not reviewed line by line.** Most guides were researched in a batch. They say so on the page, and uncertain claims are listed as open questions. Where a verdict decides a launch, follow its sources.
- **Nothing past the front door is tested.** The browser attempt stops at sign-in, and the OIDC probe reads public metadata only. No credential is issued, no consent screen is passed and no authenticated connection is made.
- **Many providers publish no timeline.** Those waits are shown as unknown, and the workbench drafts an email to ask. A listed range is the provider's own or a cited public report, and either can be out of date.
- **Prep counts are a floor.** The "what reviewers ask for" kit is found by matching the wording of each requirement, so an item can be missed.
- **Progress is not synced.** It lives in the URL and the browser. Nothing polls a provider for review status, because no provider offers it.
- **A live run can fail or time out.** It has a four minute limit including queue time. Leaving the page stops the client's wait, while the server may still save the guide.

Independent demo. Not affiliated with Composio. It reads Composio's public docs.
