/* Validates guide files against the schema and cross-field rules.
 * Usage: npx tsx scripts/validate-guides.ts [files...] (default: library and generated guides) */
import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { validateGuide } from "../src/lib/generate/validate";

const args = process.argv.slice(2);
const files = args.length ? args : ["data/guides", "data/generated"].flatMap((directory) =>
  readdirSync(directory).filter((file) => file.endsWith(".json")).map((file) => join(directory, file)),
);
let failed = 0;

for (const file of files) {
  let problems: string[];
  try {
    const raw: unknown = JSON.parse(readFileSync(file, "utf8"));
    problems = validateGuide(raw, basename(file, ".json")).problems;
  } catch (error) {
    problems = [`invalid JSON: ${(error as Error).message}`];
  }
  if (problems.length) {
    failed++;
    console.log(`FAIL ${file}`);
    for (const problem of problems) console.log(`  - ${problem}`);
  } else console.log(`ok   ${file}`);
}
console.log(`\n${files.length - failed}/${files.length} valid`);
process.exitCode = failed ? 1 : 0;
