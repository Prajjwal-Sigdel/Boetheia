# Roadmap: Storage, Context Engine, Website, LLM Layer

Scope: the website for storing experiences (UI + API + storage), the context builder, and the LLM reasoning layer.
Out of scope here: the extension that reads the page DOM (built by another team member). We connect through one agreed JSON contract: the **PageSnapshot**.

Working rules:
- One phase at a time. Each phase = **learn → build → checkpoint → commit**.
- Concept before code. Technical depth first, C/C++ mapping where it helps.
- Never start a phase until the previous checkpoint passes.
- Branch: `storage/repository`. Commit when one small thing works and can be described in one sentence (no "and"). Push at the end of every session.

---

## 0. The system and the two contracts

```text
Extension side                       Storage + engine side
────────────────────                  ───────────────────────────────────────────
DOM ─► PageSnapshot (contract A) ───► Context builder ─► LLM layer ─► structured plan ─► extension highlights
                                           ▲
 Website UI ─► API ─► Repository ─► Experience / WEF (contract B)
```

| Contract | Direction | Lifetime | Stored? |
|---|---|---|---|
| **A: PageSnapshot** | extension → context builder | seconds (current page) | No |
| **B: Experience (WEF)** | website/storage → context builder | permanent recipe | Yes |

Rule: PageSnapshot is input data, Experience is stored knowledge. Never mix them.

---

## 1. Proposed PageSnapshot v0 (our own format)

Goal: small, privacy-safe, and enough for the model to refer to elements by **temporary id**, never by invented selectors.

```json
{
  "schema_version": "0.1",
  "captured_at": "2026-12-02T10:00:00Z",
  "url": "https://transport.example.gov/services",
  "domain": "transport.example.gov",
  "title": "Citizen Services",
  "headings": [{ "level": 1, "text": "Citizen Services" }],
  "elements": [
    {
      "id": "el_001",
      "role": "link",
      "accessible_name": "Driving Licence",
      "text": "Driving Licence",
      "href": "/services/driving-licence",
      "nearby_heading": "Citizen Services",
      "visible": true,
      "disabled": false
    }
  ]
}
```

Design decisions (to confirm with the extension owner):
- `id` is unique **within one snapshot only** and regenerated each capture.
- Only interactive/landmark elements (links, buttons, form controls, headings). No full DOM dump.
- **Never** capture values typed into inputs (passwords, ID numbers, payment data).
- Cap size (for example max N elements) so context stays small.
- `schema_version` lets the format evolve without breaking either side.
- Page text is **untrusted data**; it is never treated as instructions.

---

## 2. Phases

### Phase 0: Setup
- **Learn:** what Node.js is (V8 outside the browser), npm (package manager), `package.json` (project manifest), TypeScript basics (types erased at runtime), ES modules.
- **Build:** `packages/experience-core/` with its own `package.json`, `tsconfig.json`, scripts (`typecheck`, `test`).
- **Checkpoint:** `npm run typecheck` passes on an empty project.
- **Commits:** `init experience-core package`, `add tsconfig`.

### Phase 1: Data contracts
- **Learn:** TS interfaces, union types, optional fields, `unknown` vs `any`; JSON Schema (`type`, `required`, `enum`, `additionalProperties`, `$ref`); Ajv.
- **Build:** `Experience` type, `PageSnapshot` type, matching JSON Schemas, a `validate()` function for each.
- **Checkpoint:** valid sample passes; samples with a missing field, wrong enum value, or extra field fail.
- **Commits:** one per type, one per schema, one per validator.

### Phase 2: Sample data and validation script
- **Learn:** Node `fs`/`path`, parsing JSON, exit codes.
- **Build:** two sample experiences (renew licence, find contacts), 2 sample snapshots (hand-made), `npm run validate:experiences`.
- **Checkpoint:** script prints VALID for good files and exits non-zero on a bad one.

### Phase 3: Repository (M2)
- **Learn:** interfaces vs implementations, `Promise`/`async`/`await`, `T | null`, why `getByDomain` returns `[]` not `null`.
- **Build:** `ExperienceRepository` interface, `JsonRepository`, domain index builder, unique-id and duplicate handling policy.
- **Checkpoint:** tests for `getAll`, `getById` (known and unknown), `getByDomain` (match, no match, lookalike domain `notexample.gov` must not match).

### Phase 4: Retrieval (rule-based)
(Confirm with team who owns this. The context builder needs it either way.)
- **Learn:** hostname normalization, URL pattern matching, text normalization, weighted scoring.
- **Build:** exact domain match, URL pattern match, intent/synonym keyword match, ranking, exclude `deprecated`/`outdated`.
- **Checkpoint:** "renew my licence" ranks the renewal experience first; unrelated goal returns nothing rather than a guess.

### Phase 5: Context builder (M4)
- **Learn:** structuring model input, token/size limits, treating page text as untrusted.
- **Build:** one pure function `buildContext(snapshot, query, repository)` returning a structured object: website, page, user goal, best experience (full workflow), other candidates (titles only), prerequisites, trust status.
- **Checkpoint:** deterministic tests on hand-made snapshots; no experience found gives a valid limited context; injected text in page content does not alter the safety fields.

### Phase 6: Backend API for the website
- **Learn:** HTTP basics (methods, status codes, JSON bodies), REST routes, input validation at the boundary, CORS (browser rule that decides which sites may call your API).
- **Decide first:** backend stack (pick one the team knows well and keep it simple) and database (start with the JSON repository or SQLite; PostgreSQL later behind the same interface).
- **Build:** endpoints such as `GET /websites/{domain}/experiences`, `GET /experiences/{id}`, `POST /experiences` (validates against the schema before saving).
- **Checkpoint:** invalid POST is rejected with a clear error; valid POST is retrievable.

### Phase 7: Website UI (add/edit experiences)
- **Learn:** React forms (controlled inputs), state, calling an API with `fetch`, showing validation errors.
- **Build:** form for goal, website, steps (add/remove/reorder), trust status `draft` by default, preview of the JSON.
- **Checkpoint:** create an experience in the UI, see it come back through the API, validated.

### Phase 8: LLM layer
- **Learn:** provider-independent interface, structured output (model returns JSON), validating model output, prompt injection, why a model response is never permission to act.
- **Build:** `LlmProvider` interface, prompt built from the Phase 5 context, strict output contract (`response`, `steps[{target_element_id, action, requires_confirmation}]`), a validator that rejects ids not in the snapshot and any `click` without confirmation.
- **Checkpoint:** with a fake provider, bad outputs are rejected; with a real one, the plan references only real element ids.

### Phase 9: Integration with the extension
- **Build:** extension sends PageSnapshot + question → the engine service returns the validated plan → extension highlights.
- **Checkpoint:** on the test site, a question produces a highlight on the correct link, end to end.

---

## 3. Suggested build order recap

```text
0 Setup → 1 Contracts → 2 Samples+script → 3 Repository → 4 Retrieval
        → 5 Context builder → 6 API → 7 UI → 8 LLM → 9 Integration
```

Reason: everything after Phase 1 depends on the data shapes, and the model comes last because it only consumes the context that Phases 1 to 5 produce.

---

## 4. Open questions for the team

1. Will the extension owner adopt PageSnapshot v0 (or a modified version we agree on)?
2. Who owns retrieval (Phase 4)?
3. Which backend stack and database?
4. Which LLM provider for the first test?
5. Who is the final owner of the WEF schema (M1)?
6. Which of the two local branches, `main` or `master`, is the real one?
