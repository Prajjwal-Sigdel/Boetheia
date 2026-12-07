import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { validateExperience } from "../src/validation/validate-experience.js";

const ROOT = "data/experiences";

function findJsonFiles(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) found.push(...findJsonFiles(full));
    else if (name.endsWith(".json")) found.push(full);
  }
  return found.sort();
}

let invalidCount = 0;
const files = findJsonFiles(ROOT);

for (const file of files) {
  const label = relative(".", file);
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    console.log(`INVALID: ${label}\n  not valid JSON: ${(e as Error).message}`);
    invalidCount++;
    continue;
  }
  const result = validateExperience(data);
  if (result.valid) {
    console.log(`VALID:   ${label}`);
  } else {
    console.log(`INVALID: ${label}`);
    for (const err of result.errors) {
      console.log(`  ${err.instancePath || "(root)"} ${err.message}`);
    }
    invalidCount++;
  }
}

console.log(`\nChecked ${files.length} file(s), ${invalidCount} invalid.`);
process.exit(invalidCount > 0 ? 1 : 0);