// src/inspection/identify.ts

import type {
  ElementIdentification,
  ElementLocator,
  LocatorStrategy,
  RawElement,
  Confidence,
} from "../types.js";

import { normalizeText } from "./normalize.js";

/**
 * Locator generation and ranking.
 *
 * This module operates on the normalized RawElement model. It does not
 * query the live DOM, execute selectors, or claim that a generated
 * locator has been runtime-verified.
 *
 * Privacy:
 * - Uses only the sanitized attributes already present in RawElement.
 * - Never reads form values, passwords, or arbitrary DOM properties.
 * - Does not generate locators from URLs.
 */

const MAX_LOCATOR_TEXT = 160;

type UnknownRecord = Record<string, unknown>;

interface LocatorCandidate {
  strategy: LocatorStrategy;
  value: string;
  confidence: Confidence;
  source: "observed" | "generated";
  priority: number;
}

/**
 * Safely treats an object as a record.
 *
 * This lets the locator builder tolerate optional metadata fields
 * without assuming that every element has every attribute.
 */
function asRecord(value: unknown): UnknownRecord {
  if (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  ) {
    return value as UnknownRecord;
  }

  return {};
}

function getPath(
  value: unknown,
  path: readonly string[],
): unknown {
  let current: unknown = value;

  for (const key of path) {
    current = asRecord(current)[key];
  }

  return current;
}

function getString(
  value: unknown,
  path: readonly string[],
): string | null {
  const candidate = getPath(value, path);

  if (typeof candidate !== "string") return null;

  const normalized = normalizeText(candidate, MAX_LOCATOR_TEXT);

  return normalized || null;
}

function escapeCssString(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\a ")
    .replace(/\r/g, "\\d ");
}

function escapeCssIdentifier(value: string): string {
  // CSS identifier escaping for common characters.
  // Attribute selectors are preferred for arbitrary IDs.
  return value.replace(
    /[^a-zA-Z0-9_-]/g,
    (character) => `\\${character.codePointAt(0)!.toString(16)} `,
  );
}

function createLocator(
  candidate: LocatorCandidate,
  matchCount: number | null,
): ElementLocator {
  const unique = matchCount === 1;

  return {
    strategy: candidate.strategy,
    value: candidate.value,
    unique,
    matchCount,
    confidence: unique
      ? candidate.confidence
      : candidate.confidence === "high"
        ? "medium"
        : candidate.confidence,
    source: candidate.source,
  };
}

function getElementId(element: RawElement): string {
  return getString(element, ["identity", "elementId"]) ?? "";
}

function getTagName(element: RawElement): string | null {
  return getString(element, ["identity", "tagName"])?.toLowerCase() ?? null;
}

function getDOMId(element: RawElement): string | null {
  return getString(element, ["identity", "domId"]);
}

function getTestId(element: RawElement): string | null {
  const dataAttributes = getPath(element, [
    "attributes",
    "dataAttributes",
  ]);

  const attributes = asRecord(dataAttributes);

  const possibleKeys = [
    "data-testid",
    "data-test-id",
    "data-test",
    "data-cy",
    "data-qa",
  ];

  for (const key of possibleKeys) {
    const value = attributes[key];

    if (typeof value !== "string") continue;

    const normalized = normalizeText(value, MAX_LOCATOR_TEXT);

    if (normalized) return normalized;
  }

  // Some inspectors may expose the test ID as a top-level
  // normalized attribute instead of inside dataAttributes.
  return (
    getString(element, ["attributes", "testId"]) ??
    getString(element, ["identity", "testId"])
  );
}

function getRole(element: RawElement): string | null {
  return (
    getString(element, ["accessibility", "role"]) ??
    getString(element, ["identity", "role"])
  );
}

function getAccessibleName(element: RawElement): string | null {
  return getString(element, ["accessibility", "name"]);
}

function getVisibleText(element: RawElement): string | null {
  return getString(element, ["text"]);
}

/**
 * Count exact DOM ID occurrences in the captured element set.
 *
 * This is evidence from the inspection snapshot, not a guarantee that
 * no uninspected element elsewhere on the page uses the same ID.
 */
function countDOMId(
  elements: readonly RawElement[],
  domId: string,
): number {
  return elements.reduce((count, element) => {
    return count + (getDOMId(element) === domId ? 1 : 0);
  }, 0);
}

function countTestId(
  elements: readonly RawElement[],
  testId: string,
): number {
  return elements.reduce((count, element) => {
    return count + (getTestId(element) === testId ? 1 : 0);
  }, 0);
}

function countRoleName(
  elements: readonly RawElement[],
  role: string,
  name: string,
): number {
  return elements.reduce((count, element) => {
    return (
      count +
      Number(
        getRole(element) === role &&
          getAccessibleName(element) === name,
      )
    );
  }, 0);
}

function countText(
  elements: readonly RawElement[],
  text: string,
): number {
  return elements.reduce((count, element) => {
    return count + Number(getVisibleText(element) === text);
  }, 0);
}

/**
 * Build locator candidates for one element.
 *
 * `matchCount` is calculated against the supplied inspection set.
 * It is null when the candidate cannot be counted reliably.
 */
function buildCandidates(
  element: RawElement,
  elements: readonly RawElement[],
): Array<{
  candidate: LocatorCandidate;
  matchCount: number | null;
}> {
  const candidates: Array<{
    candidate: LocatorCandidate;
    matchCount: number | null;
  }> = [];

  const domId = getDOMId(element);

  if (domId) {
    candidates.push({
      candidate: {
        strategy: "dom-id",
        value: domId,
        confidence: "high",
        source: "observed",
        priority: 100,
      },
      matchCount: countDOMId(elements, domId),
    });
  }

  const testId = getTestId(element);

  if (testId) {
    candidates.push({
      candidate: {
        strategy: "test-id",
        value: testId,
        confidence: "high",
        source: "observed",
        priority: 95,
      },
      matchCount: countTestId(elements, testId),
    });
  }

  const tagName = getTagName(element);
  const role = getRole(element);
  const name = getAccessibleName(element);

  if (tagName) {
    const cssValue = domId
      ? `#${escapeCssIdentifier(domId)}`
      : testId
        ? `[data-testid="${escapeCssString(testId)}"]`
        : role
          ? `${tagName}[role="${escapeCssString(role)}"]`
          : tagName;

    candidates.push({
      candidate: {
        strategy: "css",
        value: cssValue,
        confidence: domId || testId ? "high" : "low",
        source: "generated",
        priority: domId || testId ? 90 : 35,
      },
      // A CSS selector generated from a partial snapshot cannot
      // be reliably evaluated here.
      matchCount: domId
        ? countDOMId(elements, domId)
        : testId
          ? countTestId(elements, testId)
          : null,
    });
  }

  if (role && name) {
    candidates.push({
      candidate: {
        strategy: "role-name",
        value: `${role} >> ${JSON.stringify(name)}`,
        confidence: "high",
        source: "observed",
        priority: 80,
      },
      matchCount: countRoleName(elements, role, name),
    });
  }

  const text = getVisibleText(element);

  if (text) {
    candidates.push({
      candidate: {
        strategy: "text",
        value: text,
        confidence: "medium",
        source: "observed",
        priority: 45,
      },
      matchCount: countText(elements, text),
    });
  }

  return candidates;
}

/**
 * Rank locator candidates.
 *
 * Unique candidates are preferred. When multiple candidates are unique,
 * their priority determines the primary locator.
 *
 * Non-unique candidates are retained as alternatives, but are never
 * promoted over a unique candidate.
 */
function rankCandidates(
  candidates: ReturnType<typeof buildCandidates>,
): ElementIdentification {
  const locators = candidates
    .map(({ candidate, matchCount }) =>
      createLocator(candidate, matchCount),
    )
    .sort((a, b) => {
      const aUnique = Number(a.unique);
      const bUnique = Number(b.unique);

      if (aUnique !== bUnique) return bUnique - aUnique;

      const aPriority =
        candidates.find(
          (item) =>
            item.candidate.strategy === a.strategy &&
            item.candidate.value === a.value,
        )?.candidate.priority ?? 0;

      const bPriority =
        candidates.find(
          (item) =>
            item.candidate.strategy === b.strategy &&
            item.candidate.value === b.value,
        )?.candidate.priority ?? 0;

      return bPriority - aPriority;
    });

  const primary = locators[0] ?? null;

  return {
    primary,
    alternatives: primary
      ? locators.filter((locator) => locator !== primary)
      : [],
    identifiable: locators.some((locator) => locator.unique),
  };
}

/**
 * Identify one element against the supplied inspection set.
 *
 * The element must be included in `elements` for match counts to be
 * meaningful.
 */
export function identifyElement(
  element: RawElement,
  elements: readonly RawElement[],
): ElementIdentification {
  const elementId = getElementId(element);

  if (!elementId) {
    return {
      primary: null,
      alternatives: [],
      identifiable: false,
    };
  }

  const candidates = buildCandidates(element, elements);

  return rankCandidates(candidates);
}

/**
 * Enrich all RawElements with locator identification metadata.
 *
 * Returns the same array and mutates each element's `identification`
 * field. This matches the enrichment pattern used by the inspection
 * pipeline.
 */
export function identifyElements(
  elements: RawElement[],
): RawElement[] {
  for (const element of elements) {
    element.identification = identifyElement(element, elements);
  }

  return elements;
}