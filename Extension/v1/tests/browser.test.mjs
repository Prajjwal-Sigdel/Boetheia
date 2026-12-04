// Real-browser verification of src/content/* (needs Playwright + Chromium).
//   npm run test:browser          runs the checks
//   UPDATE_FIXTURE=1 npm run test:browser   also rewrites tests/fixtures/sample-raw-snapshot.json
// If Playwright is not installed the test skips instead of failing.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function loadPlaywright() {
  try { return await import('playwright'); } catch { /* try PLAYWRIGHT_PATH next */ }
  if (process.env.PLAYWRIGHT_PATH) return createRequire(process.env.PLAYWRIGHT_PATH)('playwright');
  return null;
}
const playwright = await loadPlaywright();
if (!playwright) { console.log('SKIP: playwright not installed (npm i -D playwright, or set PLAYWRIGHT_PATH)'); process.exit(0); }

const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html' : 'text/javascript' });
    res.end(data);
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;
const mod = (name) => `${base}/.tmp/build/content/${name}.js`;

const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
page.on('pageerror', (e) => { console.error('PAGE ERROR', e.message); process.exitCode = 1; });
await page.goto(`${base}/tests/fixtures/sample-site.html`);

let passed = 0;
const ok = (cond, label) => { assert.ok(cond, label); passed++; console.log('PASS', label); };
const run = (name, fn, arg) => page.evaluate(async ([u, f, a]) => (await import(u))[f](a), [mod(name), fn, arg]);
const capture = (options) => run('capture', 'captureSnapshot', options);
const by = (snap, name, kind) => snap.elements.find((e) => e.name.text === name && (!kind || e.kind === kind));
const refOf = (snap, e) => ({ documentId: snap.session.documentId, id: e.id, selector: e.locator.selector, fingerprint: e.locator.fingerprint, role: e.role, name: e.name.text });

// ---- capture
const a = await capture();
if (process.env.UPDATE_FIXTURE) fs.writeFileSync(path.join(root, 'tests/fixtures/sample-raw-snapshot.json'), JSON.stringify(a, null, 2));

ok(by(a, 'Registry Statement').geometry.visibility === 'clipped' && by(a, 'np-extensions').geometry.visibility === 'clipped', 'collapsed submenu: every item is clipped');
ok(by(a, 'Home').geometry.visibility === 'visible', 'ordinary link is visible');
const combo = a.elements.find((e) => e.role === 'combobox' && !e.native);
ok(combo.name.text === '' && !JSON.stringify(a).includes('"name":{"text":".com.np"'), 'custom dropdown: current value is not used as its name');
ok(combo.states.expanded === false && combo.states.hasPopup === 'listbox', 'ARIA state captured on custom combobox');
ok(by(a, 'Agree').states.checked === null && by(a, 'Individual').states.checked === null, 'checked state is NOT collected by default');
ok(by(a, 'Overview', 'widget').states.selected === true, 'tab selected state captured');
ok(by(a, 'More information').states.expanded === false, '<summary> exposes disclosure state');
ok(by(a, 'Registry policy').fileType === 'pdf', 'file type detected from href');
ok(by(a, 'Reset').href.includes('token=REDACTED') && by(a, 'Reset').href.includes('page=2'), 'secret query value redacted, other params kept');
ok(by(a, 'Open chat').destination === 'script' && by(a, 'Open chat').href === null, 'javascript: href dropped');
ok(a.elements.every((e, i) => e.order === i), 'order is dense document order');
ok(new Set(a.elements.map((e) => e.id)).size === a.elements.length, 'ids are unique');
const form = a.elements.find((e) => e.kind === 'form');
ok(form.fieldIds.includes(combo.id) && form.submitIds.length === 1, 'custom control joins its form by containment; submit detected');
ok(a.elements.find((e) => e.id === by(a, 'Next slide').id).type === 'button', 'submit button with no form is reported as plain button');
const text = JSON.stringify(a);
ok(!text.includes('TYPED-SECRET-VALUE'), 'typed input value never captured');
ok(!text.includes('private-customer-domain'), 'table cell contents never captured');
ok(!text.includes('foo-private'), 'alert text never captured');
ok(!text.includes('/never') && !text.includes('/clone'), 'display:none and aria-hidden subtrees excluded');
ok(by(a, 'Shadow button') && by(a, 'Shadow link'), 'open shadow DOM is traversed');
ok(a.coverage.frames.found === 1 && a.diagnostics.some((d) => d.code === 'frames-not-inspected'), 'iframe reported, not inspected');

// ---- opt-in control state
const withState = await capture({ includeControlState: true });
ok(by(withState, 'Agree').states.checked === true, 'includeControlState=true records checked (opt-in only)');

// ---- scroll awareness + stable ids
await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await page.waitForTimeout(100);
const b = await capture();
ok(by(b, 'Contact', 'link').id === by(a, 'Contact', 'link').id, 'ids stable across captures');
ok(!by(a, 'Contact', 'link').geometry.inViewport && by(b, 'Contact', 'link').geometry.inViewport, 'inViewport follows the scroll position');
ok(by(a, 'Contact', 'link').geometry.box.y === by(b, 'Contact', 'link').geometry.box.y, 'document-space box does not change with scroll');
ok(b.viewport.scrollY > 2000 && b.session.sequence > a.session.sequence, 'viewport and session sequence recorded');
await page.evaluate(() => window.scrollTo(0, 0));

// ---- locator tiers + highlight
const target = refOf(a, by(a, 'Partner site'));
const resolve = (ref) => page.evaluate(async ([u, r]) => { const x = (await import(u)).resolveElement(r); return { method: x.method, text: x.element?.textContent }; }, [mod('identity'), ref]);
ok((await resolve(target)).method === 'registry', 'locator tier 1: registry id');
ok((await resolve({ ...target, documentId: 'OLD' })).method === 'selector', 'locator tier 2: selector after a page reload');
ok((await resolve({ ...target, documentId: 'OLD', selector: 'div > nope:nth-of-type(9)' })).method === 'fingerprint', 'locator tier 3: fingerprint when the selector is stale');
const hl = await page.evaluate(async ([u, r]) => ({ res: (await import(u)).highlight(r), overlays: document.querySelectorAll('[data-boetheia-overlay]').length }), [mod('highlight'), target]);
ok(hl.res.found && hl.overlays === 1, 'highlight draws a single overlay');
ok((await capture()).elements.length === a.elements.length, 'overlay is never captured');
await run('highlight', 'clearHighlight');

// ---- passive recorder
await run('behavior-recorder', 'startRecording');
await page.click('#t2');
await page.waitForTimeout(1500);
await page.click('#accept');
await page.waitForTimeout(1500);
const obs = await run('behavior-recorder', 'readObservations');
ok(obs.length === 2 && obs.every((o) => o.trigger.isTrusted), 'recorder saw two trusted clicks');
ok(obs[0].outcomes.some((o) => o.type === 'attribute-changed' && o.attribute === 'aria-selected' && o.to === 'true'), 'observed: tab selection changed');
ok(obs[1].outcomes.some((o) => o.type === 'attribute-changed' && o.attribute === 'hidden'), 'observed: dialog hidden after accept');
ok(!JSON.stringify(obs).includes('TYPED'), 'observations contain no values');
await run('behavior-recorder', 'stopRecording');

// ---- message wiring (content/index.ts) with a mocked chrome.runtime
await page.evaluate(() => {
  window.__listeners = [];
  window.chrome = { runtime: { id: 'ext-id', onMessage: { addListener: (fn) => window.__listeners.push(fn) } } };
});
await page.evaluate(async (u) => { await import(u); await import(u + '?second-load'); }, mod('index'));
ok((await page.evaluate(() => window.__listeners.length)) === 1, 'content script registers exactly one listener even if loaded twice');
const send = (message, senderId = 'ext-id') => page.evaluate(
  ([m, id]) => new Promise((resolve) => {
    const handled = window.__listeners[0](m, { id }, resolve);
    if (handled === false) resolve('IGNORED');
  }),
  [message, senderId],
);
const pong = await send({ boetheia: 1, type: 'PING' });
ok(pong.ok && pong.data.extractorVersion === '3.0.0' && pong.data.recording === false, 'PING answered');
const cap = await send({ boetheia: 1, type: 'CAPTURE', options: { limits: { link: 3 } } });
ok(cap.ok && cap.data.layer === 'raw' && cap.data.coverage.byKind.link.reason === 'item-limit', 'CAPTURE honours options and reports truncation');
ok(cap.data.elements.filter((e) => e.kind === 'link').length >= 3, 'in-viewport links survive the item limit');
ok((await send({ boetheia: 1, type: 'PING' }, 'some-other-extension')) === 'IGNORED', 'messages from other senders are ignored');
ok((await send({ boetheia: 1, type: 'WIPE' })) === 'IGNORED', 'unknown message types are ignored');
const bad = await send({ boetheia: 1, type: 'HIGHLIGHT', ref: { documentId: 'x', id: 'e1', selector: '::bad::', fingerprint: 'zz', role: 'link', name: 'nope' } });
ok(bad.ok && bad.data.found === false, 'HIGHLIGHT on a vanished element answers found:false, not an error');

console.log(`\n${passed} browser checks passed`);
await browser.close();
server.close();
