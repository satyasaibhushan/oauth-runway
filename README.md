# OAuth Runway

**Which OAuth approval do you start first?** Live at [oauth.bhushan.fun](https://oauth.bhushan.fun).

A developer building an agent product wants their users to connect Gmail, Salesforce or Xero. Setting up an OAuth app takes minutes. Getting real users past the consent screen can take an afternoon, six weeks and a security audit, or a partner contract, and for a lot of providers nobody publishes which. The wait is what sets the launch date, a developer cannot shorten a provider's queue, and the only thing they control is the day they join it and whether the submission is complete the first time. Today they find that out by reading scattered docs after the build is done.

## What it does

- **Launch plan.** Pick the apps your users need to connect. One page says which provider to start with, what to do next and who does it, what to do when something blocks you, and what is proven. The wait is drawn on a day scale. Everything else is written as steps. Progress lives in the URL: the link you share is the plan with its checkmarks and submit dates.
- **Checklist guides.** One guide per app, with an ordered list of steps (agent, you, or both), a "Prepare once" kit of what reviewers ask for, a fix next to every blocker, and a ready email to the provider when no timeline is published. Where Composio runs its own OAuth app, the guide says so first: your users can connect today on Composio's app, and you register your own when you need your brand, scopes or limits.
- **Live research.** Type any app name or website. The pipeline resolves the provider, reads its public developer docs, opens the developer console in a sandbox browser until it reaches a sign-in or payment wall, and saves a guide that validates against the same schema. Sources appear as they are found, the guide fills in when research finishes, and the saved guide lives at `/g/<slug>`.
- **Findings.** What the guides have in common, counted from the guide files on every page load, not typed in.
- **API.** Every guide as JSON and Markdown, an `llms.txt` index, and a documented link format for progress, so a coding agent can follow a guide and tick off steps.

## Product decisions and what was learned

- **A plan, not a library.** The first version was a reference to every provider. A developer does not need to compare providers. They need to know what to submit this week.
- **Setup is never the slow part.** 103 of 107 apps put the top of the setup estimate at an hour or less, so the first version's chart of setup time said almost nothing. The wait is the whole story: 42 apps have none, 22 publish a range, and 43 publish no timeline at all.
- **Unknown is an answer.** When no cited source gives a review time, the guide says so and draws an open bar. A guessed range looks like data and people schedule launches from data. No central value such as a median is shown: it would be over the 22 apps that do publish a range, and say nothing about the other 43.
- **Managed app first.** Composio runs its own OAuth app for 50 of the 107, including 28 of the 65 where you wait or cannot be told how long.
- **Effort is written, the wait is drawn.** Only the provider's wait goes on a time axis, because it is the one number you cannot shorten.
- **Agents stop at sign-in, payment and CAPTCHA, and the stop becomes your step.** The sandbox browser never signs in, pays, accepts terms or solves a CAPTCHA. Where it stopped is recorded with the page it reached.
- **Evidence on every claim, markers only where it is not a cited page.** 94% of claims cite a page, so a label on each would bury the ones that matter. A claim that is our reasoning, is unconfirmed, or was tried in a real browser carries a marker. The browser marker says what was seen: the agent opened this page and stopped here. It never implies the step was completed.
- **One lookup.** A typed name and a pasted URL go through the same resolver: exact host first, then exact name or alias, then fuzzy, and ambiguous matches are returned as a choice. `drive.google.com` resolves to Google Drive, not Gmail.

## How it works

```
src/lib/guide-schema.ts      zod contract for every guide (library, live, API)
src/lib/derive.ts            wait buckets, gate labels, prep kit, submit step, plan math, prompts
src/lib/plan-state.ts        launch plan state and its URL encoding
src/lib/lookup.ts            one resolver for typed names and pasted URLs
src/lib/findings.ts          the aggregates behind /findings
docs/GUIDE_AUTHORING.md      the rules guide research follows (evidence, difficulty, clocks)
data/apps.json               the app list, with Composio slugs and managed-OAuth flags
data/composio-catalog.json   Composio's own split of managed and bring-your-own toolkits
data/guides/*.json           library guides, checked by `npm run validate:guides`
data/generated/*.json        live-generated guides
data/attempts/<slug>/*.png   browser attempt screenshots
src/lib/generate/            resolve, research, browser attempt, synthesis, validate, save
src/lib/llm/                 provider adapters: hosted in production, local options for development
src/app/api/generate         POST, streams server-sent events (contract in src/lib/generate/events.ts)
src/app/api/guides           JSON and Markdown for every guide
src/components/runway/       the design system: wait bars, checklists, charts, evidence marks
```

Guides are read from disk on every request, so a guide saved a second ago is already served. Every number on `/findings` is computed from those files when the page loads, with the same derived fields (`derive.ts`) the guide pages use.

Progress links are plain query strings: `/plan?a=gmail.7f.2,slack.1&k=5&s=2026-12-06`. Each app is `slug.done.submitted`, `done` is a hex bitmask of checked steps, `k` is a bitmask of prep items marked ready and `s` is the start date. The full format is documented on `/for-agents`.

## Run it

```bash
npm install
npm run dev                       # http://localhost:3000
npm run validate:guides           # schema and cross-field checks on every guide
npm test                          # unit tests
npx tsc --noEmit                  # types
npx tsx scripts/generate-guide.ts "Pipedrive"   # the live pipeline from the terminal
```

Environment names: `LLM_PROVIDER`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_EXTRACT_MODEL`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `NEXT_PUBLIC_SITE_URL`, `CHROMIUM_PATH`. Live research needs a configured provider and a Chromium for the sandbox attempt. Everything else runs without keys.

## Known limits

- **Batch guides are not reviewed line by line.** Most guides were researched in a batch. They say so on the page, and their uncertain claims are listed as open questions. Where a guide's verdict decides a launch, follow its sources.
- **The sandbox stops at sign-in, so nothing past the front door is tested.** The few "tried in a real browser" markers mean a page was opened and the run stopped before signing in. No credential was issued, no consent screen was passed and no API call was made.
- **Many providers publish no timeline.** 43 of 107 have none, so the plan treats them as unknown and drafts an email to ask. A listed range is the provider's own or a cited public report, and either can be out of date.
- **Prep counts are a floor.** The "what reviewers ask for" kit is found by matching the wording of each app's requirements, so an item can be missed.
- **Progress is not synced.** It lives in the URL and in the browser. Nothing polls a provider for review status, because no provider offers it.
- **A live run can fail or time out.** It has a four minute limit including queue time, and navigating away stops the client's wait while the server may still save the guide.

Independent demo. Not affiliated with Composio. It reads Composio's public docs.
