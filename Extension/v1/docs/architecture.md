# Boētheia architecture

## The one rule
The inspector records what is in the DOM. It never decides what anything means.
Meaning lives in later layers that only point backwards:

    enrichment (AI)  ->  behavior  ->  structure  ->  raw (DOM facts)

| Layer | Written by | Contains | May contain guesses? |
|---|---|---|---|
| raw | `src/content/*` (in the page) | elements, names, roles, states, geometry, ids, locators, coverage | no |
| structure | `src/structure/*` | containment tree, heading/landmark outline, per-element context, navigation groupings | no (pure re-arrangement) |
| behavior | `src/behavior/*` + recorder | **declared** (markup states it, with evidence) and **observed** (watched happening) | no: unknown outcomes are `outcomeKnown:false` |
| enrichment | an LLM or a person, via `src/ai/*` | purposes, descriptions, user tasks, navigation plans, with confidence + evidence | yes, and labelled as such |

## Data flow

    page DOM
      -> content/dom-walker      candidates in composed document order
      -> content/visibility      rendered? clipped? in viewport? (IntersectionObserver)
      -> content/roles+states+accessibility+forms+containers+urls
      -> content/identity        stable ids (e12), locators, fingerprints
      -> content/capture         RawSnapshot            (message: CAPTURE)
    extension
      -> structure/*             StructureModel
      -> behavior/declared       DeclaredInteraction[]  (+ observed from RECORDING_READ)
      -> pipeline.buildDocument  BoetheiaDocument       -> storage (session)
      -> normalize/*             labels, quality, duplicates, availability
      -> ai/context-builder      LLMContext (redacted, id-grounded text)
      -> ai/prompts              messages + JSON schemas for a model
      -> ai/enrichment-validate  model output checked against real ids

## Modules

    src/schema/       types only; one file per layer (+ options, document)
    src/content/      the ONLY code that touches the page DOM
    src/structure/    raw -> structure (pure)
    src/behavior/     raw -> declared behavior (pure)
    src/normalize/    normalisation + redaction (pure)
    src/ai/           context text, prompts, validators (pure)
    src/messaging/    protocol.ts (types + guard) / client.ts (chrome.* calls)
    src/storage/      session docs, local settings
    src/popup/        UI
    src/pipeline.ts   glue

Everything except `content/`, `messaging/client.ts`, `storage/` and `popup/` is
DOM-free and chrome-free, so it runs in Node tests, a service worker or a server.

## Privacy defaults
- No input values, selected options, textarea text, table cells, alert text or page prose.
- `checked` state only with `includeControlState: true`.
- Custom dropdowns whose accessible name is their current value are detected and withheld.
- URL credentials removed; secret-looking query values replaced by REDACTED.
- Redaction (emails, phones, user-listed terms) is applied when building AI context, not in the raw capture.
- Documents live in `chrome.storage.session` only. Permissions: `activeTab`, `scripting`, `storage`; no host permissions.

## Known limits (also emitted in every snapshot as `coverage.limitations`)
closed shadow roots, iframe contents, canvas/media, CSS-generated content,
non-semantic click targets (divs with onclick), nested scroll containers,
display:none content, plain page text.
