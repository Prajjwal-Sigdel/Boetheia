import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Experience } from "../types/experience.js";
import type { ExperienceRepository } from "./experience-repository.js";
import { validateExperience } from "../validation/validate-experience.js";

function findJsonFiles(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) found.push(...findJsonFiles(full));
    else if (name.endsWith(".json")) found.push(full);
  }
  return found.sort();
}

function normalizeDomain(domain: string): string {
  return domain.trim().toLowerCase();
}

export class JsonRepository implements ExperienceRepository {
  private experiences: Experience[] = [];

  constructor(rootDir: string) {
    const seen = new Set<string>();
    for (const file of findJsonFiles(rootDir)) {
      const data: unknown = JSON.parse(readFileSync(file, "utf8"));
      const result = validateExperience(data);
      if (!result.valid) {
        throw new Error(`Invalid experience file: ${file}`);
      }
      const exp = data as Experience;
      if (seen.has(exp.id)) {
        throw new Error(`Duplicate experience id "${exp.id}" in ${file}`);
      }
      seen.add(exp.id);
      this.experiences.push(exp);
    }
  }

  async getAll(): Promise<Experience[]> {
    return [...this.experiences];
  }

  async getById(id: string): Promise<Experience | null> {
    return this.experiences.find((e) => e.id === id) ?? null;
  }

  async getByDomain(domain: string): Promise<Experience[]> {
    const wanted = normalizeDomain(domain);
    return this.experiences.filter(
      (e) => normalizeDomain(e.website.domain) === wanted
    );
  }
}