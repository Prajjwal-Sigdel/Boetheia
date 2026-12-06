/**
 * Inspect the currently rendered page and return a JSON-safe snapshot.
 *
 * IMPORTANT: chrome.scripting.executeScript({ func }) serializes this function
 * to source text and runs it inside the page. That means it must be fully
 * self-contained: no references to anything outside its own body (imports of
 * *types* are fine because they are erased at compile time).
 *
 * Privacy rules enforced here:
 *  - form control values are never read (no `.value`, no `.checked`, no options)
 *  - text content of <input>, <textarea> and <select> is never included in names
 *  - URLs lose their query string, fragment (page URL) and credentials
 */
export function inspectPage() {
    const MAX_ITEMS = 200;
    const MAX_TEXT = 120;
    const FORM_ROLES = new Set([
        'textbox', 'searchbox', 'combobox', 'listbox',
        'checkbox', 'radio', 'switch', 'slider', 'spinbutton',
    ]);
    const LANDMARK_ROLES = new Set([
        'banner', 'complementary', 'contentinfo', 'form',
        'main', 'navigation', 'region', 'search',
    ]);
    // Elements whose text must never be read into an accessible name.
    const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'INPUT', 'TEXTAREA', 'SELECT']);
    const INPUT_ROLES = {
        button: 'button', submit: 'button', reset: 'button', image: 'button',
        checkbox: 'checkbox', radio: 'radio', range: 'slider', number: 'spinbutton',
        search: 'searchbox', email: 'textbox', tel: 'textbox', text: 'textbox',
        url: 'textbox', password: 'textbox',
    };
    const CANDIDATE_SELECTOR = 'a[href], area[href], button, input, select, textarea, h1, h2, h3, h4, h5, h6, ' +
        'nav, main, header, footer, aside, section, form, search, [role]';
    const LANDMARK_ANCESTOR_SELECTOR = 'nav, main, header, footer, aside, search, [role="navigation"], [role="main"], ' +
        '[role="banner"], [role="contentinfo"], [role="complementary"], [role="search"]';
    // ---------------------------------------------------------------- helpers
    const clean = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
    const clip = (s) => (s.length > MAX_TEXT ? s.slice(0, MAX_TEXT - 1) + '…' : s);
    /** querySelectorAll that also looks inside open shadow roots. */
    const queryAllDeep = (selector, root = document) => {
        const found = Array.from(root.querySelectorAll(selector));
        for (const host of Array.from(root.querySelectorAll('*'))) {
            if (host.shadowRoot)
                found.push(...queryAllDeep(selector, host.shadowRoot));
        }
        return found;
    };
    const safeUrl = (raw, keepHash) => {
        try {
            const u = new URL(raw, document.baseURI);
            if (u.protocol === 'javascript:' || u.protocol === 'data:' || u.protocol === 'blob:') {
                return u.protocol; // never keep script or inline payloads
            }
            if (u.protocol === 'mailto:' || u.protocol === 'tel:')
                return u.protocol + u.pathname;
            u.username = '';
            u.password = '';
            u.search = '';
            if (!keepHash)
                u.hash = '';
            return u.href;
        }
        catch {
            return '';
        }
    };
    const isRendered = (el) => {
        if (el.closest('[hidden], [aria-hidden="true"]'))
            return false;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0)
            return false;
        return getComputedStyle(el).visibility !== 'hidden';
    };
    const inViewport = (el) => {
        const r = el.getBoundingClientRect();
        return r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
    };
    // ------------------------------------------------------------------ roles
    /** Explicit role attribute, otherwise the implicit role of the element. */
    const getRole = (el) => {
        const explicit = el.getAttribute('role')?.trim().split(/\s+/)[0]?.toLowerCase();
        if (explicit)
            return explicit;
        const tag = el.tagName.toLowerCase();
        if (/^h[1-6]$/.test(tag))
            return 'heading';
        switch (tag) {
            case 'a':
            case 'area':
                return el.hasAttribute('href') ? 'link' : null;
            case 'button':
                return 'button';
            case 'textarea':
                return 'textbox';
            case 'select': {
                const s = el;
                return s.multiple || s.size > 1 ? 'listbox' : 'combobox';
            }
            case 'input': {
                const input = el;
                const role = INPUT_ROLES[input.type] ?? null;
                if (role === 'textbox' && input.hasAttribute('list'))
                    return 'combobox';
                return role;
            }
            case 'nav':
                return 'navigation';
            case 'main':
                return 'main';
            case 'aside':
                return 'complementary';
            case 'search':
                return 'search';
            case 'form':
                return 'form'; // only exposed as a landmark when it has a name
            case 'section':
                return 'region'; // only exposed as a landmark when it has a name
            case 'header':
                return el.closest('article, aside, main, nav, section') ? null : 'banner';
            case 'footer':
                return el.closest('article, aside, main, nav, section') ? null : 'contentinfo';
            default:
                return null;
        }
    };
    const landmarkOf = (el) => {
        let ancestor = el.parentElement?.closest(LANDMARK_ANCESTOR_SELECTOR) ?? null;
        while (ancestor) {
            const role = getRole(ancestor);
            if (role && LANDMARK_ROLES.has(role))
                return role;
            ancestor = ancestor.parentElement?.closest(LANDMARK_ANCESTOR_SELECTOR) ?? null;
        }
        return null;
    };
    // ------------------------------------------------------- accessible names
    /** Text a node contributes to a name. Skips hidden nodes and form controls. */
    const contentText = (node, depth = 0) => {
        if (depth > 20)
            return '';
        if (node.nodeType === Node.TEXT_NODE)
            return node.textContent ?? '';
        if (!(node instanceof Element))
            return '';
        if (SKIP_TAGS.has(node.tagName))
            return '';
        if (depth > 0) {
            if (node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true')
                return '';
            const own = clean(node.getAttribute('aria-label'));
            if (own)
                return own;
        }
        if (node.tagName === 'IMG')
            return node.getAttribute('alt') ?? '';
        let out = '';
        for (const child of Array.from(node.childNodes)) {
            out += child instanceof Element ? ' ' + contentText(child, depth + 1) + ' ' : contentText(child, depth + 1);
        }
        return out;
    };
    /**
     * Simplified version of the W3C accessible name computation. Good enough to
     * learn from and to match elements; not a full implementation of the spec.
     * `allowContent` is false for landmarks and form controls, which should not
     * be named by everything inside them.
     */
    const accessibleName = (el, allowContent) => {
        const result = (name, source) => ({ name: clip(clean(name)), source });
        const labelledby = el.getAttribute('aria-labelledby');
        if (labelledby) {
            const root = el.getRootNode();
            const text = labelledby
                .split(/\s+/)
                .map((id) => {
                const ref = id ? root.getElementById?.(id) : null;
                return ref ? clean(ref.getAttribute('aria-label')) || contentText(ref) : '';
            })
                .join(' ');
            if (clean(text))
                return result(text, 'aria-labelledby');
        }
        const ariaLabel = clean(el.getAttribute('aria-label'));
        if (ariaLabel)
            return result(ariaLabel, 'aria-label');
        const tag = el.tagName.toLowerCase();
        const isField = tag === 'input' || tag === 'select' || tag === 'textarea';
        // <label for=...> or a wrapping <label>. contentText() skips the control itself,
        // so what the user typed can never leak into the label text.
        const labels = el.labels;
        if (labels && labels.length > 0) {
            const text = Array.from(labels, (l) => contentText(l)).join(' ');
            if (clean(text))
                return result(text, 'label');
        }
        const inputType = tag === 'input' ? el.type : '';
        if (tag === 'img' || inputType === 'image') {
            const alt = clean(el.getAttribute('alt'));
            if (alt)
                return result(alt, 'alt');
        }
        if (inputType === 'button' || inputType === 'submit' || inputType === 'reset') {
            const value = clean(el.getAttribute('value')); // the attribute written by the site, not user input
            if (value)
                return result(value, 'value');
        }
        if (allowContent && !isField && tag !== 'img') {
            const text = contentText(el);
            if (clean(text))
                return result(text, 'content');
        }
        const title = clean(el.getAttribute('title'));
        if (title)
            return result(title, 'title');
        if (tag === 'input' || tag === 'textarea') {
            const placeholder = clean(el.getAttribute('placeholder'));
            if (placeholder)
                return result(placeholder, 'placeholder');
        }
        return { name: '', source: 'none' };
    };
    // ------------------------------------------------------------- collection
    const headings = [];
    const landmarks = [];
    const links = [];
    const buttons = [];
    const formControls = [];
    const truncated = {};
    const add = (key, list, item) => {
        if (list.length >= MAX_ITEMS)
            truncated[key] = true;
        else
            list.push(item);
    };
    const seen = new Set();
    for (const el of queryAllDeep(CANDIDATE_SELECTOR)) {
        if (seen.has(el))
            continue;
        seen.add(el);
        if (!isRendered(el))
            continue;
        const role = getRole(el);
        if (!role)
            continue;
        const tag = el.tagName.toLowerCase();
        if (role === 'heading') {
            const { name } = accessibleName(el, true);
            const level = Number(el.getAttribute('aria-level')) || Number(/^h([1-6])$/.exec(tag)?.[1]) || 2;
            if (name)
                add('headings', headings, { level, name });
        }
        else if (role === 'link') {
            const { name, source } = accessibleName(el, true);
            const rawHref = el.href || el.getAttribute('href');
            let external = false;
            try {
                external = !!rawHref && new URL(rawHref, document.baseURI).origin !== location.origin;
            }
            catch { /* leave false */ }
            add('links', links, {
                role: 'link',
                name,
                nameSource: source,
                href: rawHref ? safeUrl(rawHref, true) : null,
                external,
                landmark: landmarkOf(el),
                inViewport: inViewport(el),
            });
        }
        else if (role === 'button') {
            const { name, source } = accessibleName(el, true);
            const expanded = el.getAttribute('aria-expanded');
            add('buttons', buttons, {
                role: 'button',
                name,
                nameSource: source,
                tag,
                type: tag === 'button' || tag === 'input' ? el.type : null,
                disabled: el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true',
                expanded: expanded === 'true' ? true : expanded === 'false' ? false : null,
                landmark: landmarkOf(el),
                inViewport: inViewport(el),
            });
        }
        else if (FORM_ROLES.has(role)) {
            const { name, source } = accessibleName(el, false);
            const field = el;
            // NOTE: no value, checked state, selected option or textarea text is read here.
            add('formControls', formControls, {
                role,
                tag,
                inputType: tag === 'input' ? field.type : null,
                name,
                nameSource: source,
                required: field.required === true || el.getAttribute('aria-required') === 'true',
                disabled: el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true',
                readOnly: field.readOnly === true,
                placeholder: clip(clean(el.getAttribute('placeholder'))) || null,
                autocomplete: clean(el.getAttribute('autocomplete')) || null,
                landmark: landmarkOf(el),
                inViewport: inViewport(el),
            });
        }
        else if (LANDMARK_ROLES.has(role)) {
            const { name } = accessibleName(el, false);
            // <section> and <form> only count as landmarks when they are named.
            if (!name && (role === 'region' || role === 'form'))
                continue;
            add('landmarks', landmarks, { role, name });
        }
    }
    return {
        capturedAt: new Date().toISOString(),
        page: {
            title: clip(clean(document.title)),
            url: safeUrl(location.href, false),
            lang: document.documentElement.lang || null,
        },
        headings,
        landmarks,
        links,
        buttons,
        formControls,
        truncated,
    };
}
