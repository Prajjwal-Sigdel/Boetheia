// Loads the compiled inspector exactly the way executeScript does (function -> source text -> page).
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../dist/page-inspector.js', import.meta.url), 'utf8')
  .replace('export function inspectPage', 'function inspectPage');
const pageUrl = pathToFileURL(new URL('./test-page.html', import.meta.url).pathname).href + '?token=abc#frag';

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pageUrl);
const snap = await page.evaluate(`(() => { ${src}; return inspectPage(); })()`);
await browser.close();

const json = JSON.stringify(snap);
console.log(JSON.stringify(snap, null, 2));

// Privacy: nothing the user typed/selected may appear anywhere.
for (const secret of ['PREFILLED-SECRET', 'hunter2', 'TEXTAREA-SECRET', 'OPTION-SECRET', 'HIDDEN-SECRET', 'SECRET123', 'subject=secret', 'alert(', 'token=abc', 'frag']) {
  assert.ok(!json.includes(secret), `leaked: ${secret}`);
}
assert.equal(snap.page.title, 'Transport Department — Test Page');
assert.ok(snap.page.url.endsWith('test-page.html'));
assert.deepEqual(snap.headings.map(h => h.name), ['Driving licence services', 'Renew your licence', 'Unnamed section heading', 'Related']);
assert.ok(snap.landmarks.some(l => l.role === 'navigation' && l.name === 'Primary menu'));
assert.ok(snap.landmarks.some(l => l.role === 'region' && l.name === 'Renew your licence'));
assert.ok(snap.landmarks.some(l => l.role === 'form' && l.name === 'Licence renewal'));
assert.ok(!snap.landmarks.some(l => l.role === 'region' && !l.name), 'unnamed section must not be a landmark');
const names = snap.links.map(l => l.name);
assert.ok(names.includes('Citizen Services') && names.includes('Help') && names.includes('Home') && names.includes('Shadow link'));
assert.ok(!names.includes('Hidden link'));
assert.equal(snap.links.find(l => l.name === 'Help').external, true);
assert.equal(snap.links.find(l => l.name === 'Contact us').landmark, 'contentinfo');
assert.equal(snap.links.find(l => l.name === 'Citizen Services').landmark, 'navigation');
const ctl = Object.fromEntries(snap.formControls.map(c => [c.name || c.inputType, c]));
assert.equal(ctl['Licence number'].nameSource, 'label');
assert.equal(ctl['Licence number'].required, true);
assert.equal(ctl['Password'].inputType, 'password');
assert.equal(ctl['Notes'].role, 'textbox');
assert.equal(ctl['Category'].role, 'combobox');
assert.equal(ctl['Search forms'].nameSource, 'placeholder');
assert.ok(!snap.formControls.some(c => c.inputType === 'hidden'));
assert.ok(snap.buttons.some(b => b.name === 'Renew now'));
assert.equal(snap.buttons.find(b => b.name === 'Open help').expanded, false);
assert.equal(snap.buttons.find(b => b.name === 'Save draft').disabled, true);
assert.ok(snap.buttons.some(b => b.name === 'Custom button' && b.tag === 'div'));
console.log('\nALL ASSERTIONS PASSED');
