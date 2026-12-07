import type { Experience } from "../types/experience.js";

export interface ExperienceRepository {
  getAll(): Promise<Experience[]>;
  getById(id: string): Promise<Experience | null>;
  getByDomain(domain: string): Promise<Experience[]>;
}