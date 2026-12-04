// Pure pipeline tests: raw snapshot -> structure -> behavior -> normalize -> AI context -> validators.
// Runs in plain Node against a snapshot captured in a real browser (tests/fixtures/sample-raw-snapshot.json).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const build = (p) => import(path.join(root, '.tmp/build', p));
const { buildDocument } = await build('pipeline.js');
const { normalize } = await build('normalize/normalize.js');
const { createRedactor, DEFAULT_REDACTION } = await build('normalize/redact.js');
const { buildLLMContext } = await build('ai/context-builder.js');
const { validateEnrichment, validateNavigationPlan } = await build('ai/enrichment-validate.js');
const { isContentRequest } = await build('messaging/protocol.js');

const raw = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/sample-raw-snapshot.json'), 'utf8'));
const doc = buildDocument(raw);
const { structure, behavior } = doc;

let passed = 0;
const test = (label, fn) => { fn(); passed++; console.log('PASS', label); };
const find = (name, kind) => raw.elements.find((e) => e.name.text === name && (!kind || e.kind === kind));
const ctxOf = (id) => structure.elementContext[id];

// ------------------------------------------------------------- layering
test('document keeps layers separate; enrichment starts empty', () => {
  assert.equal(doc.enrichment, null);
  assert.equal(doc.raw.layer, 'raw');
  assert.equal(structure.layer, 'structure');
  assert.equal(behavior.layer, 'behavior');
  assert.equal(JSON.stringify(raw).includes('purpose'), false, 'raw layer must not contain interpretations');
});

test('raw snapshot contains no user-entered data', () => {
  const text = JSON.stringify(raw);
  for (const secret of ['TYPED-SECRET-VALUE', 'private-customer-domain', 'foo-private']) assert.equal(text.includes(secret), false, secret);
});

// ------------------------------------------------------------ structure
test('every element has context and a section that exists', () => {
  const sections = new Set(structure.sections.map((s) => s.id));
  for (const e of raw.elements) {
    const c = ctxOf(e.id);
    assert.ok(c, e.id);
    assert.ok(sections.has(c.sectionId), `${e.id} section`);
  }
});

test('outline: headings scope the form fields beneath them', () => {
  const search = find('eg. domainname');
  assert.deepEqual(ctxOf(search.id).sectionPath, ['Apply new domain']);
  assert.equal(ctxOf(search.id).formId, raw.elements.find((e) => e.kind === 'form').id);
});

test('outline: a dialog scopes its own contents', () => {
  const accept = find('Accept cookies');
  const dialog = raw.elements.find((e) => e.kind === 'dialog');
  assert.equal(ctxOf(accept.id).dialogId, dialog.id);
  assert.ok(ctxOf(accept.id).sectionPath.includes('Cookie notice'));
});

test('outline: footer heading does not swallow main content (landmark scope)', () => {
  const contact = find('Contact', 'link');
  assert.deepEqual(ctxOf(contact.id).sectionPath, ['[contentinfo]', 'Contact']);
  assert.deepEqual(ctxOf(find('eg. domainname').id).sectionPath.includes('Contact'), false);
});

test('containment: parents precede children and ids resolve', () => {
  const byId = new Map(raw.elements.map((e) => [e.id, e]));
  for (const e of raw.elements) if (e.parentId) assert.ok(byId.get(e.parentId).order < e.order);
  for (const [parent, kids] of Object.entries(structure.containment.children)) for (const k of kids) assert.equal(byId.get(k).parentId, parent);
});

// ----------------------------------------------------------- navigation
test('navigation: breadcrumb only when the site labels one', () => {
  const nav = structure.navigation;
  assert.ok(nav.breadcrumb);
  assert.equal(nav.breadcrumb.linkIds.length, 2);
  assert.equal(nav.breadcrumb.currentLinkId, find('Domains', 'link').id);
});

test('navigation: unique destinations, early anchor, link lists', () => {
  const nav = structure.navigation;
  const root = nav.targets.find((t) => new URL(t.href).pathname === '/' && t.destination === 'internal');
  assert.ok(root.linkIds.length >= 2, 'Home appears in menu and breadcrumb');
  assert.deepEqual(nav.earlyAnchorLinkIds, [find('Skip to content').id]);
  assert.ok(nav.linkLists.some((l) => l.linkIds.includes(find('Home').id)));
});

// ------------------------------------------------------------- behavior
const declaredFor = (name, kind) => behavior.declared.find((d) => d.elementId === find(name, kind).id);

test('declared: submit button cites form attributes as evidence', () => {
  const d = declaredFor('Search', 'button');
  assert.equal(d.kind, 'submit-form');
  assert.ok(d.outcomeKnown);
  assert.ok(d.evidence.some((e) => e.field === 'action' && e.value.endsWith('/checkdomain')));
});

test('declared: unknown outcomes are marked, never guessed', () => {
  assert.equal(declaredFor('Open chat').kind, 'script-action');
  assert.equal(declaredFor('Open chat').outcomeKnown, false);
  assert.equal(declaredFor('Next slide').kind, 'activate');
  assert.equal(declaredFor('Next slide').outcomeKnown, false);
});

test('declared: pdf, mailto, anchor, tab, disclosure', () => {
  assert.equal(declaredFor('Registry policy').kind, 'download');
  assert.equal(declaredFor('hostmaster@example.com.np').kind, 'open-external-app');
  assert.equal(declaredFor('Skip to content').kind, 'jump-to-anchor');
  assert.equal(declaredFor('History', 'widget').kind, 'select-tab');
  assert.equal(declaredFor('More information').kind, 'toggle-disclosure');
});

// ------------------------------------------------------------ normalize
const view = normalize(raw, structure);
test('normalize: collapsed items are hidden-until-revealed; far items say how far', () => {
  assert.equal(view.byId[find('np-extensions').id].availability, 'hidden-until-revealed');
  const contact = view.byId[find('Contact', 'link').id];
  assert.equal(contact.availability, 'scroll-down');
  assert.ok(contact.screensAway > 1);
});

test('normalize: exact duplicate links collapse; generic labels get context', () => {
  const menuHome = find('Home', 'link');
  const crumbHome = raw.elements.filter((e) => e.name.text === 'Home' && e.kind === 'link')[1];
  assert.equal(view.byId[crumbHome.id].duplicateOf, menuHome.id);
  const next = view.byId[find('Next', 'link').id];
  assert.equal(next.labelQuality, 'generic');
  assert.ok(next.disambiguator);
});

test('normalize: image-only link is flagged, not silently unnamed', () => {
  const logo = view.byId[raw.elements[0].id];
  assert.equal(logo.labelQuality, 'empty');
  assert.equal(logo.labelHint, 'image');
});

// ------------------------------------------------------------- redaction
test('redaction: emails, phones and user terms', () => {
  const r = createRedactor({ ...DEFAULT_REDACTION, terms: ['Prajjwal Sigdel'] });
  assert.equal(r('mail hostmaster@example.com.np now'), 'mail [email] now');
  assert.equal(r('call +977-1-4211963 or ९७७-१-४२११९६३'), 'call [phone] or [phone]');
  assert.equal(r('Hello prajjwal sigdel'), 'Hello [redacted]');
  assert.equal(r('Page 2 of 10'), 'Page 2 of 10');
});

// ------------------------------------------------------------ AI context
const context = buildLLMContext(doc);
test('context: grounded — every id in the text is listed as valid', () => {
  const ids = new Set(context.text.match(/\b[es]\d+\b/g));
  const valid = new Set([...context.validElementIds, ...context.validSectionIds]);
  for (const id of ids) assert.ok(valid.has(id), `${id} appears in text but not in valid ids`);
});

test('context: redacted and free of captured secrets', () => {
  assert.equal(context.text.includes('hostmaster@example.com.np'), false);
  assert.ok(context.text.includes('[email]'));
  assert.equal(/tel:\+977/.test(context.text), false);
  assert.equal(context.text.includes('TYPED-SECRET'), false);
});

test('context: shows structure, state and reachability', () => {
  assert.match(context.text, /h2 "Apply new domain"/);
  assert.match(context.text, /form · POST \/checkdomain/);
  assert.match(context.text, /hidden-until-revealed/);
  assert.match(context.text, /below:\d/);
  assert.match(context.text, /table 3 rows × 3 cols · columns: S\.N\. \| Domain \| Status/);
  assert.match(context.text, /dialog modal "Cookie notice"/);
  assert.match(context.text, /Not captured: iframe contents/);
});

test('context: budget keeps what matters and says what was dropped', () => {
  const small = buildLLMContext(doc, { maxElements: 6 });
  assert.match(small.text, /more element\(s\) not shown/);
  assert.ok(small.stats.elementsOmitted > 0);
  assert.ok(small.text.includes(find('Search', 'button').id), 'submit button survives a tight budget'); assert.match(small.text, /form · POST/, 'form line survives with its fields');
  assert.ok(small.stats.estimatedTokens < context.stats.estimatedTokens);
});

test('context: user redaction terms apply', () => {
  const c = buildLLMContext(doc, { redaction: { ...DEFAULT_REDACTION, terms: ['Registry policy'] } });
  assert.equal(c.text.includes('Registry policy'), false);
});

// ------------------------------------------------------------ validators
const layers = { raw, structure, behavior };
const generator = { kind: 'llm', model: 'test', promptVersion: 'x', generatedAt: '2026-01-01T00:00:00Z' };
const id = (name, kind) => find(name, kind).id;

test('enrichment: unknown ids dropped, ungrounded confidence capped, bad evidence removed', () => {
  const { layer, issues } = validateEnrichment({
    elements: [
      { elementId: id('Search', 'button'), purpose: 'Runs the availability search', description: 'd', confidence: 0.9, evidence: [{ kind: 'declared', id: `d_${id('Search', 'button')}` }, { kind: 'element', id: 'e99999' }] },
      { elementId: id('Home', 'link'), purpose: 'Goes home', description: '', confidence: 0.95, evidence: [] },
      { elementId: 'e99999', purpose: 'ghost', description: '', confidence: 1, evidence: [] },
    ],
    sections: [{ sectionId: 's999', purpose: 'ghost', confidence: 1, evidence: [] }],
    tasks: [{ taskId: 't1', intent: 'check a domain', description: '', entryElementIds: [id('eg. domainname')], confidence: 0.7, evidence: [{ kind: 'section', id: 's1' }] }],
  }, layers, generator);
  assert.equal(layer.elements.length, 2);
  assert.equal(layer.elements[0].evidence.length, 1, 'unknown evidence removed');
  assert.equal(layer.elements[1].confidence, 0.3, 'ungrounded claim capped');
  assert.equal(layer.sections.length, 0);
  assert.equal(layer.tasks.length, 1);
  assert.equal(layer.origin, 'ai-inference');
  assert.ok(issues.some((i) => /unknown element/.test(i.message)));
});

const step = (action, target, extra = {}) => ({ step: 1, action, targetId: target, instruction: 'do it', userSupplies: null, expectedOutcome: null, confidence: 0.8, evidence: [{ kind: 'element', id: target }], ...extra });

test('plan: a sound plan passes', () => {
  const { plan, issues } = validateNavigationPlan({ goal: 'check a domain', steps: [
    step('type', id('eg. domainname'), { userSupplies: 'the domain name to check' }),
    step('click', id('Search', 'button'), { expectedOutcome: 'Submits the search form' }),
  ], assumptions: [], unresolved: [] }, layers);
  assert.ok(plan, JSON.stringify(issues));
  assert.deepEqual(plan.steps.map((s) => s.step), [1, 2]);
});

test('plan: hallucinated ids, wrong actions and missing user input are rejected', () => {
  const bad = (steps) => validateNavigationPlan({ goal: 'g', steps, assumptions: [], unresolved: [] }, layers);
  assert.equal(bad([step('click', 'e99999')]).plan, null);
  assert.equal(bad([step('type', id('Home', 'link'), { userSupplies: 'x' })]).plan, null, 'cannot type into a link');
  assert.equal(bad([step('type', id('eg. domainname'))]).plan, null, 'type needs userSupplies');
  assert.equal(bad([step('select-option', id('eg. domainname'), { userSupplies: 'x' })]).plan, null);
  assert.equal(bad([step('open-menu', id('Home', 'link'))]).plan, null, 'no popup/expanded state');
});

test('plan: hidden targets need an earlier revealing step', () => {
  const hidden = id('np-extensions');
  const withoutReveal = validateNavigationPlan({ goal: 'g', steps: [step('click', hidden)], assumptions: [], unresolved: [] }, layers);
  assert.equal(withoutReveal.plan, null);
  const withReveal = validateNavigationPlan({ goal: 'g', steps: [step('click', id('.np Domain', 'link')), step('click', hidden)], assumptions: [], unresolved: [] }, layers);
  assert.ok(withReveal.plan);
});

test('plan: non-strict mode returns the plan together with its issues', () => {
  const { plan, issues } = validateNavigationPlan({ goal: 'g', steps: [step('click', id('Search', 'button')), step('click', 'e99999')], assumptions: [], unresolved: [] }, layers, { strict: false });
  assert.equal(plan.steps.length, 1);
  assert.ok(issues.some((i) => i.severity === 'error'));
});

// -------------------------------------------------------------- messaging
test('messaging: only well-formed protocol messages are accepted', () => {
  assert.ok(isContentRequest({ boetheia: 1, type: 'CAPTURE' }));
  assert.equal(isContentRequest({ boetheia: 2, type: 'CAPTURE' }), false);
  assert.equal(isContentRequest({ boetheia: 1, type: 'DELETE_EVERYTHING' }), false);
  assert.equal(isContentRequest('CAPTURE'), false);
  assert.equal(isContentRequest(null), false);
});

console.log(`\n${passed} pipeline tests passed`);
