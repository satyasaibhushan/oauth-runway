/* Validates guide JSON files against the schema plus cross-field rules.
 * Usage: npx tsx scripts/validate-guides.ts [files...]   (default: data/guides/*.json)
 * Exit code 0 only when every file passes. */
import { readFileSync, readdirSync } from "node:fs";
import { join, basename } from "node:path";
import { Guide } from "../src/lib/guide-schema";

const args = process.argv.slice(2);
const files = args.length ? args : readdirSync("data/guides").filter((f) => f.endsWith(".json")).map((f) => join("data/guides", f));
let failed = 0;

for (const file of files) {
  const problems: string[] = [];
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    problems.push(`invalid JSON: ${(e as Error).message}`);
  }
  if (raw !== undefined) {
    const parsed = Guide.safeParse(raw);
    if (!parsed.success) {
      for (const i of parsed.error.issues) problems.push(`${i.path.join(".")}: ${i.message}`);
    } else {
      const g = parsed.data;
      if (basename(file, ".json") !== g.slug) problems.push(`slug "${g.slug}" must match file name`);
      const ids = new Set(g.sources.map((s) => s.id));
      const evidences: [string, { status: string; sourceIds: string[] }][] = [
        ...g.steps.map((s) => [`steps.${s.id}`, s.evidence] as [string, typeof s.evidence]),
        ...g.requirements.map((r, i) => [`requirements.${i}`, r.evidence] as [string, typeof r.evidence]),
        ...g.blockers.map((r, i) => [`blockers.${i}`, r.evidence] as [string, typeof r.evidence]),
        ...g.nuances.map((r, i) => [`nuances.${i}`, r.evidence] as [string, typeof r.evidence]),
        ...g.shortcuts.map((r, i) => [`shortcuts.${i}`, r.evidence] as [string, typeof r.evidence]),
      ];
      for (const [where, ev] of evidences) {
        for (const id of ev.sourceIds) if (!ids.has(id)) problems.push(`${where}: unknown source id "${id}"`);
        if (ev.status === "sourced" && ev.sourceIds.length === 0) problems.push(`${where}: "sourced" needs sourceIds`);
        if (ev.status === "tested" && !g.attempt.performed) problems.push(`${where}: "tested" but attempt.performed is false`);
      }
      if (g.devReady.minutes.min > g.devReady.minutes.max) problems.push("devReady.minutes min > max");
      if (g.production.days && g.production.days.min > g.production.days.max) problems.push("production.days min > max");
      if (g.difficulty === "instant" && g.production.days && g.production.days.max > 1) problems.push("instant apps cannot wait more than a day for production");
      if (g.phases.length === 0) problems.push("phases must not be empty");
    }
  }
  if (problems.length) {
    failed++;
    console.log(`FAIL ${file}`);
    for (const p of problems) console.log(`  - ${p}`);
  } else console.log(`ok   ${file}`);
}
console.log(`\n${files.length - failed}/${files.length} valid`);
process.exit(failed ? 1 : 0);
