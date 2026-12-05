# Guide fixtures

Snapshots of three reviewed guides (GitHub, Gmail, Slack), copied from `data/guides/`.

`src/lib/guides.ts` loads these only when `data/guides/` holds no valid guide and
`NODE_ENV` is not `production`, so a fresh checkout still renders every page in
development. They are never served in a production build.
