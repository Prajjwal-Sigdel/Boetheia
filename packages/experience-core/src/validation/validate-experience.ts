import { Ajv2020 } from "ajv/dist/2020.js";
import schema from "../schema/experience.schema.json" with { type: "json" };

const ajv = new Ajv2020({ allErrors: true });
const check = ajv.compile(schema);

export function validateExperience(data: unknown) {
  const valid = check(data);
  return { valid, errors: valid ? [] : (check.errors ?? []) };
}