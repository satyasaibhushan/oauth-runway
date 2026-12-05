# OAuth Runway

**How long until your users can connect?** Live at [oauth.bhushan.fun](https://oauth.bhushan.fun).

A developer building an AI agent wants their users to connect Gmail, Salesforce or Xero.
Before launch they usually need their own OAuth app registered with the provider, and
often approved. Getting a client ID takes minutes. Getting real users past the consent
screen can take an afternoon, six weeks and a paid security audit, or a partner contract.
Today you find out which one by reading scattered docs and emailing the provider.

OAuth Runway looks up any app and gives a shareable guide that says how hard it is, how
long it takes including the approval wait, what can block you, and which steps an agent
can do for you and which ones you must do yourself.

## What's in it

- **Library of 102 guides.** The app list comes from Composio's own catalogue: 46 apps
  where Composio supplies an OAuth app (teams still bring their own for branding or
  quota) and 56 where developers must bring their own. 8 guides are hand-reviewed and
  include a sandbox attempt; 94 were researched by agents and are labelled as such.
- **Live generation.** Type any app name or website. An agent finds the developer portal,
  OAuth docs and review policy, opens the real developer console in a sandbox browser
  until it hits a sign-in or payment wall, and writes a guide that validates against the
  same schema. Progress streams to the page. Typical run: 1 to 2 minutes.
- **Findings.** What the library says in aggregate: how many providers are ready in
  minutes, how long reviews take, which requirements block launches most often.
- **For agents.** Every guide is JSON at `/api/guides/<slug>`, Markdown at
  `/api/guides/<slug>.md`, and indexed in `/llms.txt`, so a developer's coding agent can
  follow it.

## Product decisions

1. **Two clocks, not one difficulty score.** Every guide separates *dev-ready* (minutes
   to a working client ID for you and test users) from *production* (days until any user
   outside your org can connect without warnings or caps). The first clock is almost
   always short and misleads on its own; the second is the real question.
2. **Five difficulty levels defined by the production gate:** instant, self-serve
   (forms only), reviewed (provider or marketplace review), audited (review plus a
   security assessment), partner-gated (partner program, paid tier or contract).
3. **Evidence on every claim.** Each step, requirement, blocker and nuance is tagged
   `tested` (an agent actually did it), `sourced` (cited page read during research),
   `inferred` (reasoned, with the reasoning) or `uncertain` (listed as an open question).
   Across the library: 595 cited sources; 1,332 sourced claims, 40 inferred, 26 uncertain.
   A guide that hides uncertainty loses trust after one wrong date.
4. **Agents stop at sign-in and payment, and the handoff is part of the guide.** The
   sandbox browser never signs in, creates accounts or solves CAPTCHAs. Where it stops
   becomes a "you do this" step with a screenshot.
5. **Focused scope.** Composio's toolkit pages already explain how to create an OAuth
   app. The gap is the approval path: time, cost, blockers and handoffs. That's the only
   thing these guides try to answer well.

## How it works

```
src/lib/guide-schema.ts      zod contract for every guide (library, live, API)
docs/GUIDE_AUTHORING.md      the rules research agents follow (evidence, difficulty, clocks)
data/apps.json               102 apps with Composio slugs and managed-OAuth flags
data/guides/*.json           library guides, validated by `npm run validate:guides`
data/generated/*.json        live-generated guides
data/attempts/<slug>/*.png   sandbox browser screenshots
src/lib/generate/            resolve → research → sandbox attempt → synthesis → validate → save
src/lib/llm/                 providers: openai (production), codex / claude CLIs and ollama (local)
src/app/api/generate         POST, streams server-sent events (see src/lib/generate/events.ts)
```

Production runs `gpt-6.2-sol` with web search through the Responses API. Locally, set
`LLM_PROVIDER=codex` (or `claude`, `ollama`) to generate guides with no API key.

## Run it

```bash
npm install
npm run dev                       # http://localhost:3000
npm run validate:guides           # schema + cross-field checks on every guide
npm test                          # unit tests
npx tsx scripts/generate-guide.ts "Pipedrive"   # live pipeline from the terminal
```

Environment: `LLM_PROVIDER` (openai, codex, claude, ollama), `OPENAI_API_KEY`,
`OPENAI_MODEL`, `OPENAI_EXTRACT_MODEL`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL`,
`NEXT_PUBLIC_SITE_URL`.

## Limits I know about

- Batch guides were researched by agents and not reviewed line by line. They say so on
  the page, and their uncertain claims are listed as open questions.
- Review times rarely have an official number. Where a range comes from forum or vendor
  reports it is tagged as such.
- Sandbox attempts stop at sign-in by design, so nothing past the console's front door
  is `tested`.

Independent demo. Not affiliated with Composio; it reads Composio's public docs.
