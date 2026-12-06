/**
 * AI CONTEXT GENERATION (prompts) — instructions and output schemas for the
 * two things a model is asked to do with a page context:
 *
 *   1. enrich    -> EnrichmentLayer  (purposes, descriptions, user tasks)
 *   2. navigate  -> NavigationPlan   (step-by-step instructions for a person)
 *
 * The prompts exist to keep the model grounded: ids from the context only,
 * every claim tied to evidence, no invented outcomes, no invented user data.
 * Whatever the model returns must still pass src/ai/enrichment-validate.ts.
 */
import type { LLMContext } from '../schema/document.js';

export const PROMPT_VERSION = 'boetheia-prompts/1';

const GROUNDING_RULES = `
GROUNDING RULES (apply to everything you write)
1. Refer to elements ONLY by ids that appear in the context (e12, e40...). Refer to sections only by s-ids. Never invent, guess or transform an id.
2. Labels are quoted verbatim from the page, in their original language and script. Do not translate them inside quotes.
3. Separate what the page states from what you infer. The context shows what the markup declares (links, forms, aria state) and what was observed. Everything else you say is an inference and needs lower confidence.
4. Every claim lists "evidence": the ids of the elements, sections or observations it rests on. A claim with no evidence must have confidence <= 0.3.
5. Confidence is a number from 0 to 1. 0.9+ only when the page itself says it. 0.5 means "plausible, not stated". Below 0.3 means "guess".
6. Do not claim what will happen after a click unless the context declares or observed it. Otherwise leave expectedOutcome null.
7. Never make up values a user would type or choose (names, domains, addresses, passwords, payment data). Describe WHAT the user must supply instead.
8. If the context does not contain what you need (element missing, hidden, not yet captured), say so in "unresolved". Do not fill the gap with a guess.
9. Output JSON only, matching the schema, with no commentary.
`.trim();

export const ENRICHMENT_SYSTEM_PROMPT = `
You interpret a web page that has been captured as structured, id-addressed text. Your job is to describe what elements and sections are FOR and what a visitor could accomplish, as hedged interpretations.

${GROUNDING_RULES}

For each form control, button, link group and section that matters, give a short "purpose" and a one-sentence "description". Then list the tasks a visitor could do ("tasks") with the element ids where each task begins. Skip decorative or redundant elements. Prefer fewer, accurate entries over exhaustive ones.
`.trim();

export const NAVIGATION_SYSTEM_PROMPT = `
You write step-by-step instructions that help a person reach a goal on a web page that has been captured as structured, id-addressed text. A human will perform each step; you never click or type anything.

${GROUNDING_RULES}

STEP RULES
- One step = one action on one element. Allowed actions: click, type, select-option, toggle, open-menu, scroll-to, read.
- "type" and "select-option" steps must set "userSupplies" to a short description of what the person must provide (for example "the domain name you want to check"). They must never contain a concrete value.
- If a target is "below:N" or "above:N", put a scroll-to step for it first. If it is "hidden-until-revealed", an earlier step must reveal it (for example open-menu on the element that controls it, or toggle/click on a collapsed disclosure). If you cannot tell what reveals it, list that in "unresolved".
- A disabled element cannot be used; say what the page shows is blocking it, or put it in "unresolved".
- Prefer elements that are in-view. Use the "label" exactly as written in the context so the person can find it.
- Passwords, one-time codes and payment details: tell the person to enter them themselves; never ask to see them.
- Write each "instruction" in the language the person asked in, but keep element labels in their original script inside quotes.
- If the goal cannot be completed from this page, say so in "unresolved" and return the steps that are possible.
`.trim();

export interface ChatMessages {
  system: string;
  user: string;
  promptVersion: string;
}

export function enrichmentMessages(context: LLMContext): ChatMessages {
  return {
    system: ENRICHMENT_SYSTEM_PROMPT,
    user: `${context.text}\n\nProduce the enrichment JSON now.`,
    promptVersion: PROMPT_VERSION,
  };
}

export function navigationMessages(context: LLMContext, goal: string, language = 'English'): ChatMessages {
  return {
    system: NAVIGATION_SYSTEM_PROMPT,
    user: `${context.text}\n\nPERSON'S GOAL: ${goal}\nRespond in: ${language}\nProduce the navigation plan JSON now.`,
    promptVersion: PROMPT_VERSION,
  };
}

// ------------------------------------------------------------ output schemas

const evidenceSchema = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      kind: { enum: ['element', 'section', 'attribute', 'declared', 'observed'] },
      id: { type: 'string' },
      field: { type: 'string' },
    },
    required: ['kind', 'id'],
    additionalProperties: false,
  },
} as const;

export const ENRICHMENT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    elements: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          elementId: { type: 'string' },
          purpose: { type: 'string' },
          description: { type: 'string' },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          evidence: evidenceSchema,
        },
        required: ['elementId', 'purpose', 'description', 'confidence', 'evidence'],
        additionalProperties: false,
      },
    },
    sections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sectionId: { type: 'string' },
          purpose: { type: 'string' },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          evidence: evidenceSchema,
        },
        required: ['sectionId', 'purpose', 'confidence', 'evidence'],
        additionalProperties: false,
      },
    },
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          intent: { type: 'string' },
          description: { type: 'string' },
          entryElementIds: { type: 'array', items: { type: 'string' } },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          evidence: evidenceSchema,
        },
        required: ['taskId', 'intent', 'description', 'entryElementIds', 'confidence', 'evidence'],
        additionalProperties: false,
      },
    },
  },
  required: ['elements', 'sections', 'tasks'],
  additionalProperties: false,
} as const;

export const NAVIGATION_PLAN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    goal: { type: 'string' },
    steps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          step: { type: 'integer', minimum: 1 },
          action: { enum: ['click', 'type', 'select-option', 'toggle', 'open-menu', 'scroll-to', 'read'] },
          targetId: { type: 'string' },
          instruction: { type: 'string' },
          userSupplies: { type: ['string', 'null'] },
          expectedOutcome: { type: ['string', 'null'] },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          evidence: evidenceSchema,
        },
        required: ['step', 'action', 'targetId', 'instruction', 'userSupplies', 'expectedOutcome', 'confidence', 'evidence'],
        additionalProperties: false,
      },
    },
    assumptions: { type: 'array', items: { type: 'string' } },
    unresolved: { type: 'array', items: { type: 'string' } },
  },
  required: ['goal', 'steps', 'assumptions', 'unresolved'],
  additionalProperties: false,
} as const;
