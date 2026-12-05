# OAuth Runway

Next.js 15 (App Router, TypeScript, Tailwind v4) app answering: how long until a
developer's users can connect an app through OAuth, and what blocks it.

- Guide contract: `src/lib/guide-schema.ts`. Authoring rules: `docs/GUIDE_AUTHORING.md`.
- Library data: `data/guides/<slug>.json` (validated by `npm run validate:guides`).
- App list (slugs, Composio slugs, managed flag): `data/apps.json`.
- Live-generated guides: `data/generated/<slug>.json` (runtime output).
- UI target: `docs/vision.html` (mockup of the four screens).
- Checks before handoff: `npm run typecheck && npm run lint && npm run build && npm run validate:guides`.
- No secrets in the repo. `.env` is gitignored.
- Env names: `LLM_PROVIDER` (openai | ollama | codex | claude), `OPENAI_API_KEY`,
  `OPENAI_MODEL`, `OPENAI_EXTRACT_MODEL`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL`.
- No AI or assistant references in commits, code comments or UI copy.
- Plain English in UI copy, no em dashes.
