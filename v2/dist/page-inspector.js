/**
 * Inspect the currently rendered page and return a JSON-safe snapshot.
 *
 * This function is serialized by chrome.scripting.executeScript({ func }).
 * Therefore, it must remain self-contained.
 *
 * Privacy:
 * - Never reads entered form values or checked states.
 * - Never reads selected options.
 * - Never includes textarea contents.
 * - Removes credentials and query strings from extracted URLs.
 * - Excludes unsafe URL protocols.
 */
export function inspectPage() {
    const MAX_ITEMS = 200;
    const MAX_TEXT = 120;
    const FORM_ROLES = new Set([
        'textbox',
        'searchbox',
        'combobox',
        'listbox',
        'checkbox',
        'radio',
        'switch',
        'slider',
        'spinbutton',
    ]);
    const LANDMARK_ROLES = new Set([
        'banner',
        'complementary',
        'contentinfo',
        'form',
        'main',
        'navigation',
        'region',
        'search',
    ]);
    const SKIP_TAGS = new Set([
        'SCRIPT',
        'STYLE',
        'NOSCRIPT',
        'TEMPLATE',
        'INPUT',
        'TEXTAREA',
        'SELECT',
    ]);
    const INPUT_ROLES = {
        button: 'button',
        submit: 'button',
        reset: 'button',
        image: 'button',
        checkbox: 'checkbox',
        radio: 'radio',
        range: 'slider',
        number: 'spinbutton',
        search: 'searchbox',
        email: 'textbox',
        tel: 'textbox',
        text: 'textbox',
        url: 'textbox',
        password: 'textbox',
    };
    const CANDIDATE_SELECTOR = 'a[href], area[href], button, input, select, textarea, ' +
        'h1, h2, h3, h4, h5, h6, nav, main, header, footer, aside, ' +
        'section, form, search, [role]';
    // ------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------
    const clean = (value) => (value ?? '').replace(/\s+/g, ' ').trim();
    const clip = (value) => value.length > MAX_TEXT
        ? value.slice(0, MAX_TEXT - 1) + '…'
        : value;
    /**
     * Search inside the document and all accessible open shadow roots.
     */
    const queryAllDeep = (selector, root = document) => {
        const found = Array.from(root.querySelectorAll(selector));
        for (const host of Array.from(root.querySelectorAll('*'))) {
            if (host.shadowRoot) {
                found.push(...queryAllDeep(selector, host.shadowRoot));
            }
        }
        return found;
    };
    /**
     * Return the composed parent.
     * This allows ancestor traversal across open shadow roots.
     */
    const composedParent = (el) => {
        if (el.parentElement)
            return el.parentElement;
        const root = el.getRootNode();
        if (root instanceof ShadowRoot) {
            return root.host;
        }
        return null;
    };
    /**
     * Sanitize URLs before storing them.
     *
     * Unsafe protocols return null.
     */
    const safeUrl = (raw) => {
        try {
            const url = new URL(raw, document.baseURI);
            if (!['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) {
                return null;
            }
            url.username = '';
            url.password = '';
            url.search = '';
            url.hash = '';
            return url.href;
        }
        catch {
            return null;
        }
    };
    /**
     * Only collect elements that are rendered.
     * Hidden elements are excluded rather than reported as visible.
     */
    const isRendered = (el) => {
        if (el.closest('[hidden], [aria-hidden="true"], [inert]')) {
            return false;
        }
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        if (rect.width === 0 && rect.height === 0) {
            return false;
        }
        if (style.display === 'none' ||
            style.visibility === 'hidden' ||
            style.visibility === 'collapse') {
            return false;
        }
        return true;
    };
    const inViewport = (el) => {
        const rect = el.getBoundingClientRect();
        return (rect.bottom > 0 &&
            rect.right > 0 &&
            rect.top < window.innerHeight &&
            rect.left < window.innerWidth);
    };
    // ------------------------------------------------------------
    // Element roles
    // ------------------------------------------------------------
    const getRole = (el) => {
        const explicit = el
            .getAttribute('role')
            ?.trim()
            .split(/\s+/)[0]
            ?.toLowerCase();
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
                const select = el;
                return select.multiple || select.size > 1
                    ? 'listbox'
                    : 'combobox';
            }
            case 'input': {
                const input = el;
                const role = INPUT_ROLES[input.type] ?? null;
                if (role === 'textbox' && input.hasAttribute('list')) {
                    return 'combobox';
                }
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
                return 'form';
            case 'section':
                return 'region';
            case 'header':
                return el.closest('article, aside, main, nav, section')
                    ? null
                    : 'banner';
            case 'footer':
                return el.closest('article, aside, main, nav, section')
                    ? null
                    : 'contentinfo';
            default:
                return null;
        }
    };
    // ------------------------------------------------------------
    // Accessible names
    // ------------------------------------------------------------
    const contentText = (node, depth = 0) => {
        if (depth > 20)
            return '';
        if (node.nodeType === Node.TEXT_NODE) {
            return node.textContent ?? '';
        }
        if (!(node instanceof Element))
            return '';
        if (SKIP_TAGS.has(node.tagName))
            return '';
        if (depth > 0) {
            if (node.hasAttribute('hidden') ||
                node.getAttribute('aria-hidden') === 'true') {
                return '';
            }
            const ownLabel = clean(node.getAttribute('aria-label'));
            if (ownLabel)
                return ownLabel;
        }
        if (node.tagName === 'IMG') {
            return node.getAttribute('alt') ?? '';
        }
        let output = '';
        for (const child of Array.from(node.childNodes)) {
            output +=
                child instanceof Element
                    ? ' ' + contentText(child, depth + 1) + ' '
                    : contentText(child, depth + 1);
        }
        return output;
    };
    /**
     * Simplified accessible-name computation.
     * This is not a complete implementation of the W3C algorithm.
     */
    const accessibleName = (el, allowContent) => {
        const result = (name, source) => ({
            name: clip(clean(name)),
            source,
        });
        const labelledby = el.getAttribute('aria-labelledby');
        if (labelledby) {
            const root = el.getRootNode();
            const text = labelledby
                .split(/\s+/)
                .map((id) => {
                const ref = root.getElementById?.(id);
                return ref
                    ? clean(ref.getAttribute('aria-label')) ||
                        contentText(ref)
                    : '';
            })
                .join(' ');
            if (clean(text)) {
                return result(text, 'aria-labelledby');
            }
        }
        const ariaLabel = clean(el.getAttribute('aria-label'));
        if (ariaLabel) {
            return result(ariaLabel, 'aria-label');
        }
        const tag = el.tagName.toLowerCase();
        const isField = [
            'input',
            'select',
            'textarea',
        ].includes(tag);
        const labels = el.labels;
        if (labels && labels.length > 0) {
            const text = Array.from(labels, (label) => contentText(label)).join(' ');
            if (clean(text)) {
                return result(text, 'label');
            }
        }
        const inputType = tag === 'input'
            ? el.type
            : '';
        if (tag === 'img' || inputType === 'image') {
            const alt = clean(el.getAttribute('alt'));
            if (alt)
                return result(alt, 'alt');
        }
        if (['button', 'submit', 'reset'].includes(inputType)) {
            const value = clean(el.getAttribute('value'));
            if (value)
                return result(value, 'value');
        }
        if (allowContent && !isField && tag !== 'img') {
            const text = contentText(el);
            if (clean(text)) {
                return result(text, 'text');
            }
        }
        const title = clean(el.getAttribute('title'));
        if (title)
            return result(title, 'title');
        if (tag === 'input' || tag === 'textarea') {
            const placeholder = clean(el.getAttribute('placeholder'));
            if (placeholder) {
                return result(placeholder, 'placeholder');
            }
        }
        return {
            name: '',
            source: 'unknown',
        };
    };
    // ------------------------------------------------------------
    // Element identity and locator hints
    // ------------------------------------------------------------
    const elementIds = new WeakMap();
    const locatorFor = (el) => {
        const tag = el.tagName.toLowerCase();
        const domId = el.getAttribute('id');
        let cssSelectorHint = null;
        if (domId) {
            cssSelectorHint = `#${CSS.escape(domId)}`;
        }
        /**
         * Build a best-effort DOM path.
         * This is a locator hint, not a permanent identifier.
         */
        const pathParts = [];
        let current = el;
        while (current) {
            const currentTag = current.tagName.toLowerCase();
            let index = 1;
            let sibling = current.previousElementSibling;
            while (sibling) {
                if (sibling.tagName === current.tagName) {
                    index++;
                }
                sibling = sibling.previousElementSibling;
            }
            pathParts.unshift(`${currentTag}:nth-of-type(${index})`);
            current = current.parentElement;
        }
        const domPathHint = pathParts.join(' > ');
        if (!cssSelectorHint) {
            cssSelectorHint = domPathHint;
        }
        return {
            tag,
            domId,
            cssSelectorHint,
            domPathHint,
        };
    };
    // ------------------------------------------------------------
    // Discover candidates and assign IDs
    // ------------------------------------------------------------
    const candidates = queryAllDeep(CANDIDATE_SELECTOR);
    const seen = new Set();
    const elements = [];
    let elementCounter = 0;
    for (const el of candidates) {
        if (seen.has(el))
            continue;
        seen.add(el);
        if (!isRendered(el))
            continue;
        const role = getRole(el);
        if (!role)
            continue;
        elementCounter++;
        elementIds.set(el, `el_${String(elementCounter).padStart(5, '0')}`);
        elements.push(el);
    }
    // ------------------------------------------------------------
    // Identify actual landmark elements
    // ------------------------------------------------------------
    const landmarkElements = new Set();
    const landmarkNames = new WeakMap();
    for (const el of elements) {
        const role = getRole(el);
        if (!role || !LANDMARK_ROLES.has(role))
            continue;
        const { name, source } = accessibleName(el, false);
        // Sections and forms only qualify as landmarks when named.
        if (!name &&
            (role === 'region' || role === 'form')) {
            continue;
        }
        landmarkElements.add(el);
        landmarkNames.set(el, { name, source });
    }
    /**
     * Find the nearest ancestor landmark and return its ID.
     *
     * We use IDs rather than role strings because a page
     * can contain multiple navigation landmarks.
     */
    const landmarkIdOf = (el) => {
        let ancestor = composedParent(el);
        while (ancestor) {
            if (landmarkElements.has(ancestor)) {
                return elementIds.get(ancestor) ?? null;
            }
            ancestor = composedParent(ancestor);
        }
        return null;
    };
    const baseFor = (el) => ({
        elementId: elementIds.get(el),
        locator: locatorFor(el),
        landmarkId: landmarkIdOf(el),
        visibility: 'visible',
        inViewport: inViewport(el),
    });
    // ------------------------------------------------------------
    // Collection
    // ------------------------------------------------------------
    const headings = [];
    const landmarks = [];
    const links = [];
    const buttons = [];
    const formControls = [];
    const forms = [];
    const discovered = {
        headings: 0,
        landmarks: 0,
        links: 0,
        buttons: 0,
        formControls: 0,
        forms: 0,
    };
    const add = (key, list, item) => {
        discovered[key]++;
        if (list.length < MAX_ITEMS) {
            list.push(item);
        }
    };
    for (const el of elements) {
        const role = getRole(el);
        if (!role)
            continue;
        const tag = el.tagName.toLowerCase();
        const base = baseFor(el);
        // HEADINGS
        if (role === 'heading') {
            const { name, source } = accessibleName(el, true);
            const level = Number(el.getAttribute('aria-level')) ||
                Number(/^h([1-6])$/.exec(tag)?.[1]) ||
                2;
            if (name) {
                add('headings', headings, {
                    ...base,
                    kind: 'heading',
                    level,
                    name,
                    nameSource: source,
                });
            }
        }
        // LINKS
        else if (role === 'link') {
            const { name, source } = accessibleName(el, true);
            const rawHref = el.href ||
                el.getAttribute('href');
            const href = rawHref
                ? safeUrl(rawHref)
                : null;
            let external = false;
            if (href) {
                try {
                    const url = new URL(href);
                    external =
                        ['http:', 'https:'].includes(url.protocol) &&
                            url.origin !== location.origin;
                }
                catch {
                    external = false;
                }
            }
            add('links', links, {
                ...base,
                kind: 'link',
                role: 'link',
                name,
                nameSource: source,
                href,
                external,
                target: el.getAttribute('target'),
                rel: el.getAttribute('rel'),
            });
        }
        // BUTTONS
        else if (role === 'button') {
            const { name, source } = accessibleName(el, true);
            const expanded = el.getAttribute('aria-expanded');
            const type = tag === 'button' || tag === 'input'
                ? el.type
                : null;
            add('buttons', buttons, {
                ...base,
                kind: 'button',
                role: 'button',
                name,
                nameSource: source,
                tag,
                type,
                disabled: el.matches(':disabled') ||
                    el.getAttribute('aria-disabled') === 'true',
                expanded: expanded === 'true'
                    ? true
                    : expanded === 'false'
                        ? false
                        : null,
            });
        }
        // FORM CONTROLS
        else if (FORM_ROLES.has(role)) {
            const { name, source } = accessibleName(el, false);
            const field = el;
            add('formControls', formControls, {
                ...base,
                kind: 'form-control',
                role,
                tag,
                name,
                nameSource: source,
                inputType: tag === 'input'
                    ? field.type
                    : null,
                required: field.required === true ||
                    el.getAttribute('aria-required') === 'true',
                disabled: el.matches(':disabled') ||
                    el.getAttribute('aria-disabled') === 'true',
                readOnly: field.readOnly === true,
                placeholder: clip(clean(el.getAttribute('placeholder'))) || null,
                autocomplete: clean(el.getAttribute('autocomplete')) || null,
            });
        }
        // LANDMARKS
        else if (landmarkElements.has(el)) {
            const lm = landmarkNames.get(el);
            add('landmarks', landmarks, {
                ...base,
                kind: 'landmark',
                role,
                name: lm.name,
                nameSource: lm.source,
            });
        }
    }
    // ------------------------------------------------------------
    // Forms
    // ------------------------------------------------------------
    for (const el of elements) {
        if (el.tagName !== 'FORM')
            continue;
        const form = el;
        const elementId = elementIds.get(form);
        if (!elementId)
            continue;
        const { name } = accessibleName(form, false);
        const controlIds = [];
        const submitButtonIds = [];
        /**
         * form.elements gives controls associated with this form,
         * including controls associated through their form attribute.
         *
         * No entered values or checked states are accessed.
         */
        for (const control of Array.from(form.elements)) {
            const controlId = elementIds.get(control);
            if (!controlId)
                continue;
            const controlRole = getRole(control);
            if (controlRole === 'button') {
                const controlTag = control.tagName.toLowerCase();
                const type = controlTag === 'button' || controlTag === 'input'
                    ? control.type
                    : null;
                if (type === 'submit') {
                    submitButtonIds.push(controlId);
                }
            }
            else if (controlRole &&
                FORM_ROLES.has(controlRole)) {
                controlIds.push(controlId);
            }
        }
        add('forms', forms, {
            formId: `form_${elementId}`,
            elementId,
            name: name || null,
            action: safeUrl(form.action),
            method: form.method.toLowerCase(),
            controlIds,
            submitButtonIds,
        });
    }
    // ------------------------------------------------------------
    // Coverage report
    // ------------------------------------------------------------
    const makeCoverage = (kind, extracted) => {
        const total = discovered[kind];
        const truncated = total > MAX_ITEMS;
        return {
            discovered: total,
            extracted,
            limit: MAX_ITEMS,
            truncated,
            reason: truncated ? 'item-limit' : 'none',
        };
    };
    const coverage = {
        headings: makeCoverage('headings', headings.length),
        landmarks: makeCoverage('landmarks', landmarks.length),
        links: makeCoverage('links', links.length),
        buttons: makeCoverage('buttons', buttons.length),
        formControls: makeCoverage('formControls', formControls.length),
        forms: makeCoverage('forms', forms.length),
    };
    // ------------------------------------------------------------
    // Page metadata
    // ------------------------------------------------------------
    const pageUrl = new URL(location.href);
    pageUrl.username = '';
    pageUrl.password = '';
    pageUrl.search = '';
    pageUrl.hash = '';
    const description = document.querySelector('meta[name="description"]')?.getAttribute('content');
    return {
        schemaVersion: '2.0',
        capturedAt: new Date().toISOString(),
        extractorVersion: '2.0.0',
        page: {
            title: clip(clean(document.title)),
            url: pageUrl.href,
            origin: pageUrl.origin,
            pathname: pageUrl.pathname,
            lang: document.documentElement.lang || null,
            description: clip(clean(description)) || null,
        },
        headings,
        landmarks,
        links,
        buttons,
        formControls,
        forms,
        coverage,
    };
}
