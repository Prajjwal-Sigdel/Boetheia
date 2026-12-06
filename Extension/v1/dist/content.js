"use strict";
(() => {
  // src/schema/raw.ts
  var SCHEMA_VERSION = "3.0";
  var EXTRACTOR_VERSION = "3.0.0";
  var ELEMENT_KINDS = [
    "landmark",
    "heading",
    "link",
    "button",
    "form-control",
    "form",
    "widget",
    "dialog",
    "container",
    "frame"
  ];
  var KNOWN_LIMITATIONS = [
    "closed-shadow-roots",
    "iframe-contents",
    "canvas-and-media-content",
    "css-generated-content",
    "non-semantic-click-targets",
    "nested-scroll-containers",
    "display-none-content",
    "page-text-not-captured"
  ];

  // src/messaging/protocol.ts
  var PROTOCOL_VERSION = 1;
  var REQUEST_TYPES = /* @__PURE__ */ new Set([
    "PING",
    "CAPTURE",
    "RECORDING_START",
    "RECORDING_STOP",
    "RECORDING_READ",
    "HIGHLIGHT",
    "HIGHLIGHT_CLEAR"
  ]);
  function isContentRequest(message) {
    if (typeof message !== "object" || message === null) return false;
    const candidate = message;
    return candidate.boetheia === PROTOCOL_VERSION && typeof candidate.type === "string" && REQUEST_TYPES.has(candidate.type);
  }

  // src/schema/behavior.ts
  var OBSERVED_ATTRIBUTES = [
    "aria-expanded",
    "aria-selected",
    "aria-pressed",
    "aria-current",
    "aria-hidden",
    "hidden",
    "open"
  ];

  // src/content/dom-walker.ts
  var OVERLAY_ATTR = "data-boetheia-overlay";
  var CANDIDATE_SELECTOR = [
    "a[href]",
    "area[href]",
    "button",
    "input",
    "select",
    "textarea",
    "summary",
    "dialog",
    "iframe",
    "frame",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "nav",
    "main",
    "header",
    "footer",
    "aside",
    "section",
    "form",
    "search",
    "ul",
    "ol",
    "menu",
    "table",
    "fieldset",
    "article",
    "figure",
    "[role]",
    "[contenteditable]"
  ].join(", ");
  var PRUNE_TAGS = /* @__PURE__ */ new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD"]);
  function composedParent(el) {
    if (el.parentElement) return el.parentElement;
    const root = el.getRootNode();
    return root instanceof ShadowRoot ? root.host : null;
  }
  function collectCandidates() {
    const result = {
      candidates: [],
      domNodesVisited: 0,
      hiddenSubtrees: 0,
      frames: 0,
      openShadowRoots: 0
    };
    const start = document.documentElement;
    if (!start) return result;
    const stack = [start];
    while (stack.length > 0) {
      const el = stack.pop();
      result.domNodesVisited++;
      if (PRUNE_TAGS.has(el.tagName)) continue;
      if (el.hasAttribute(OVERLAY_ATTR)) continue;
      if (el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true" || el.hasAttribute("inert")) {
        result.hiddenSubtrees++;
        continue;
      }
      if (el.matches(CANDIDATE_SELECTOR)) result.candidates.push(el);
      if (el.tagName === "IFRAME" || el.tagName === "FRAME") {
        result.frames++;
        continue;
      }
      const light = el.children;
      for (let i = light.length - 1; i >= 0; i--) stack.push(light[i]);
      const shadow = el.shadowRoot;
      if (shadow) {
        result.openShadowRoots++;
        const shadowChildren = shadow.children;
        for (let i = shadowChildren.length - 1; i >= 0; i--) {
          stack.push(shadowChildren[i]);
        }
      }
    }
    return result;
  }

  // src/content/accessibility.ts
  var NAME_SKIP_TAGS = /* @__PURE__ */ new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "INPUT", "TEXTAREA", "SELECT"]);
  var CONTENT_NAMED_KINDS = /* @__PURE__ */ new Set(["heading", "link", "button", "widget"]);
  var clean = (value) => (value ?? "").replace(/\s+/g, " ").trim();
  function clipText(value, max) {
    if (value.length <= max) return { text: value, truncated: false };
    let end = max - 1;
    const code = value.charCodeAt(end);
    if (code >= 56320 && code <= 57343) end--;
    return { text: value.slice(0, end) + "\u2026", truncated: true };
  }
  function isHiddenNode(node) {
    if (node.hasAttribute(OVERLAY_ATTR)) return true;
    if (node.hasAttribute("hidden") || node.getAttribute("aria-hidden") === "true") return true;
    const style = getComputedStyle(node);
    return style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse";
  }
  function contentText(node, depth = 0) {
    if (depth > 20) return "";
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
    if (!(node instanceof Element)) return "";
    if (NAME_SKIP_TAGS.has(node.tagName)) return "";
    if (depth > 0) {
      if (isHiddenNode(node)) return "";
      const own = clean(node.getAttribute("aria-label"));
      if (own) return own;
    }
    const tag = node.tagName.toLowerCase();
    if (tag === "img") return node.getAttribute("alt") ?? "";
    if (tag === "svg") {
      const title = Array.from(node.children).find((child) => child.tagName.toLowerCase() === "title");
      return title?.textContent ?? "";
    }
    let out = "";
    for (const child of Array.from(node.childNodes)) {
      out += child instanceof Element ? " " + contentText(child, depth + 1) + " " : contentText(child, depth + 1);
    }
    return out;
  }
  function accessibleName(el, ctx, maxLength) {
    const tag = el.tagName.toLowerCase();
    const native = tag === "input" || tag === "select" || tag === "textarea";
    const isControl = ctx.kind === "form-control";
    const done = (text, source, mayReflectValue = false) => {
      const clipped = clipText(clean(text), maxLength);
      return { text: clipped.text, source, truncated: clipped.truncated, mayReflectValue };
    };
    const labelledby = el.getAttribute("aria-labelledby");
    if (labelledby) {
      const root = el.getRootNode();
      const parts = [];
      for (const id of labelledby.split(/\s+/)) {
        if (!id) continue;
        const target = root.getElementById(id);
        if (!target) continue;
        if (isControl && (target === el || el.contains(target))) continue;
        parts.push(clean(target.getAttribute("aria-label")) || contentText(target));
      }
      const text = clean(parts.join(" "));
      if (text) return done(text, "aria-labelledby", isControl && !native);
    }
    const ariaLabel = clean(el.getAttribute("aria-label"));
    if (ariaLabel) return done(ariaLabel, "aria-label");
    const labels = el.labels;
    if (labels && labels.length > 0) {
      const text = Array.from(labels, (label) => contentText(label)).join(" ");
      if (clean(text)) return done(text, "label");
    }
    const inputType = tag === "input" ? el.type : "";
    if (tag === "img" || inputType === "image") {
      const alt = clean(el.getAttribute("alt"));
      if (alt) return done(alt, "alt");
    }
    if (inputType === "button" || inputType === "submit" || inputType === "reset") {
      const value = clean(el.getAttribute("value"));
      if (value) return done(value, "value");
    }
    if (tag === "table") {
      const caption = el.querySelector(":scope > caption");
      const text = caption ? contentText(caption) : "";
      if (clean(text)) return done(text, "caption");
    }
    if (tag === "fieldset") {
      const legend = el.querySelector(":scope > legend");
      const text = legend ? contentText(legend) : "";
      if (clean(text)) return done(text, "legend");
    }
    if (CONTENT_NAMED_KINDS.has(ctx.kind) && !native && tag !== "img") {
      const text = contentText(el);
      if (clean(text)) return done(text, "content");
    }
    const title = clean(el.getAttribute("title"));
    if (title) return done(title, "title");
    if (tag === "input" || tag === "textarea") {
      const placeholder = clean(el.getAttribute("placeholder"));
      if (placeholder) return done(placeholder, "placeholder");
    }
    return { text: "", source: "none", truncated: false, mayReflectValue: false };
  }
  function accessibleDescription(el, options) {
    if (options.withhold) return null;
    const describedby = el.getAttribute("aria-describedby");
    if (describedby) {
      const root = el.getRootNode();
      const parts = [];
      for (const id of describedby.split(/\s+/)) {
        if (!id) continue;
        const target = root.getElementById(id);
        if (!target || target === el || el.contains(target)) continue;
        parts.push(contentText(target));
      }
      const text = clean(parts.join(" "));
      if (text) {
        const clipped = clipText(text, options.maxLength);
        return { text: clipped.text, source: "aria-describedby", truncated: clipped.truncated };
      }
    }
    if (!options.nameCameFromTitle) {
      const title = clean(el.getAttribute("title"));
      if (title) {
        const clipped = clipText(title, options.maxLength);
        return { text: clipped.text, source: "title", truncated: clipped.truncated };
      }
    }
    return null;
  }
  function contentHints(el) {
    const tag = el.tagName.toLowerCase();
    return {
      hasText: clean(el.textContent).length > 0,
      hasImage: tag === "img" || el.querySelector("img, picture") !== null,
      hasSvg: el.querySelector("svg") !== null
    };
  }

  // src/content/roles.ts
  var FORM_ROLES = /* @__PURE__ */ new Set([
    "textbox",
    "searchbox",
    "combobox",
    "listbox",
    "checkbox",
    "radio",
    "switch",
    "slider",
    "spinbutton"
  ]);
  var WIDGET_ROLES = /* @__PURE__ */ new Set([
    "tab",
    "menuitem",
    "menuitemcheckbox",
    "menuitemradio"
  ]);
  var DIALOG_ROLES = /* @__PURE__ */ new Set(["dialog", "alertdialog"]);
  var LANDMARK_ROLES = /* @__PURE__ */ new Set([
    "banner",
    "complementary",
    "contentinfo",
    "main",
    "navigation",
    "region",
    "search",
    "form"
  ]);
  var CONTAINER_ROLE_LIST = [
    "list",
    "table",
    "grid",
    "group",
    "radiogroup",
    "tablist",
    "tabpanel",
    "menu",
    "menubar",
    "toolbar",
    "tree",
    "article",
    "figure",
    "alert",
    "status",
    "log"
  ];
  var CONTAINER_ROLES = new Set(CONTAINER_ROLE_LIST);
  var INPUT_ROLES = {
    button: "button",
    submit: "button",
    reset: "button",
    image: "button",
    file: "button",
    checkbox: "checkbox",
    radio: "radio",
    range: "slider",
    number: "spinbutton",
    search: "searchbox",
    email: "textbox",
    tel: "textbox",
    text: "textbox",
    url: "textbox",
    password: "textbox",
    date: "textbox",
    "datetime-local": "textbox",
    month: "textbox",
    time: "textbox",
    week: "textbox"
  };
  function isNativeControl(el) {
    const tag = el.tagName.toLowerCase();
    return tag === "input" || tag === "select" || tag === "textarea";
  }
  function getRoleInfo(el) {
    const explicit = el.getAttribute("role")?.trim().split(/\s+/)[0]?.toLowerCase();
    if (explicit) return { role: explicit, source: "explicit" };
    const implicit = implicitRole(el);
    return implicit ? { role: implicit, source: "implicit" } : null;
  }
  function implicitRole(el) {
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) return "heading";
    switch (tag) {
      case "a":
      case "area":
        return el.hasAttribute("href") ? "link" : null;
      case "button":
        return "button";
      case "summary":
        return el.parentElement?.tagName === "DETAILS" ? "button" : null;
      case "textarea":
        return "textbox";
      case "select": {
        const select = el;
        return select.multiple || select.size > 1 ? "listbox" : "combobox";
      }
      case "input": {
        const input = el;
        const role = INPUT_ROLES[input.type] ?? null;
        if (role === "textbox" && input.hasAttribute("list")) return "combobox";
        return role;
      }
      case "nav":
        return "navigation";
      case "main":
        return "main";
      case "aside":
        return "complementary";
      case "search":
        return "search";
      case "form":
        return "form";
      case "section":
        return "region";
      case "header":
        return el.closest("article, aside, main, nav, section") ? null : "banner";
      case "footer":
        return el.closest("article, aside, main, nav, section") ? null : "contentinfo";
      case "dialog":
        return "dialog";
      case "ul":
      case "ol":
      case "menu":
        return "list";
      case "table":
        return "table";
      case "fieldset":
        return "group";
      case "article":
        return "article";
      case "figure":
        return "figure";
      case "iframe":
      case "frame":
        return "iframe";
      default:
        break;
    }
    if (el instanceof HTMLElement && el.hasAttribute("contenteditable") && el.isContentEditable) {
      return "textbox";
    }
    return null;
  }
  function kindOf(el, role) {
    const tag = el.tagName.toLowerCase();
    if (tag === "iframe" || tag === "frame") return "frame";
    if (tag === "form") return "form";
    if (role === "heading") return "heading";
    if (role === "link") return "link";
    if (role === "button") return "button";
    if (FORM_ROLES.has(role)) return "form-control";
    if (WIDGET_ROLES.has(role)) return "widget";
    if (DIALOG_ROLES.has(role)) return "dialog";
    if (LANDMARK_ROLES.has(role)) return "landmark";
    if (CONTAINER_ROLES.has(role)) return "container";
    return null;
  }

  // src/content/identity.ts
  var registry = {
    documentId: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    counter: 0,
    sequence: 0,
    ids: /* @__PURE__ */ new WeakMap(),
    refs: /* @__PURE__ */ new Map()
  };
  function currentDocumentId() {
    return registry.documentId;
  }
  function beginSnapshot() {
    registry.sequence++;
    for (const [id, el] of registry.refs) {
      if (!el.isConnected) registry.refs.delete(id);
    }
    return { documentId: registry.documentId, sequence: registry.sequence };
  }
  function idFor(el) {
    const existing = registry.ids.get(el);
    if (existing) {
      if (!registry.refs.has(existing)) registry.refs.set(existing, el);
      return existing;
    }
    registry.counter++;
    const id = `e${registry.counter}`;
    registry.ids.set(el, id);
    registry.refs.set(id, el);
    return id;
  }
  function fingerprintHref(raw) {
    if (!raw) return "";
    try {
      const url = new URL(raw.trim(), document.baseURI);
      return url.protocol === "http:" || url.protocol === "https:" ? url.origin + url.pathname : url.protocol;
    } catch {
      return "";
    }
  }
  function fingerprintOf(role, name, rawHref) {
    const input = `${role}${name}${fingerprintHref(rawHref)}`;
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }
  function hrefAttribute(el) {
    return el.getAttribute("href") ?? el.getAttributeNS("http://www.w3.org/1999/xlink", "href");
  }
  function hasUniqueId(node) {
    const id = node.getAttribute("id");
    if (!id) return false;
    const scope = node.getRootNode();
    try {
      return scope.querySelectorAll(`[id="${CSS.escape(id)}"]`).length === 1;
    } catch {
      return false;
    }
  }
  function locatorFor(el, fingerprint) {
    const parts = [];
    let node = el;
    while (node) {
      if (hasUniqueId(node)) {
        parts.unshift(`#${CSS.escape(node.id)}`);
        break;
      }
      let part = node.tagName.toLowerCase();
      const parent = node.parentElement;
      if (parent) {
        let same = 0;
        let index = 0;
        for (const sibling of Array.from(parent.children)) {
          if (sibling.tagName === node.tagName) {
            same++;
            if (sibling === node) index = same;
          }
        }
        if (same > 1) part += `:nth-of-type(${index})`;
      }
      parts.unshift(part);
      node = parent;
    }
    return {
      selector: parts.join(" > "),
      domId: el.getAttribute("id") || null,
      inShadowRoot: el.getRootNode() instanceof ShadowRoot,
      fingerprint
    };
  }
  function describeForFingerprint(el, maxNameLength) {
    const info = getRoleInfo(el);
    const role = info?.role ?? el.tagName.toLowerCase();
    const kind = info ? kindOf(el, info.role) : null;
    const name = kind ? accessibleName(el, { kind, role }, maxNameLength).text : "";
    return { role, name, href: kind === "link" ? hrefAttribute(el) : null };
  }
  function refFor(el, maxNameLength = 200) {
    const { role, name, href } = describeForFingerprint(el, maxNameLength);
    const fingerprint = fingerprintOf(role, name, href);
    return {
      documentId: registry.documentId,
      id: idFor(el),
      selector: locatorFor(el, fingerprint).selector,
      fingerprint,
      role,
      name
    };
  }
  function resolveElement(ref, maxNameLength = 200) {
    const matches = (el) => {
      const { role, name, href } = describeForFingerprint(el, maxNameLength);
      return fingerprintOf(role, name, href) === ref.fingerprint;
    };
    if (ref.documentId === registry.documentId) {
      const known = registry.refs.get(ref.id);
      if (known && known.isConnected) return { element: known, method: "registry", ambiguous: false };
    }
    try {
      const bySelector = document.querySelector(ref.selector);
      if (bySelector && matches(bySelector)) return { element: bySelector, method: "selector", ambiguous: false };
    } catch {
    }
    const candidates = collectCandidates().candidates.filter(matches);
    const only = candidates.length === 1 ? candidates[0] : void 0;
    if (only) return { element: only, method: "fingerprint", ambiguous: false };
    return { element: null, method: null, ambiguous: candidates.length > 1 };
  }

  // src/content/urls.ts
  var SENSITIVE_WORDS = /* @__PURE__ */ new Set([
    "token",
    "auth",
    "authorization",
    "key",
    "secret",
    "session",
    "sid",
    "password",
    "passwd",
    "pwd",
    "code",
    "sig",
    "signature",
    "jwt",
    "bearer",
    "otp",
    "email",
    "phone",
    "ssn"
  ]);
  var FILE_TYPES = /* @__PURE__ */ new Set([
    "pdf",
    "doc",
    "docx",
    "xls",
    "xlsx",
    "ppt",
    "pptx",
    "csv",
    "txt",
    "rtf",
    "zip",
    "rar",
    "7z",
    "jpg",
    "jpeg",
    "png",
    "gif",
    "webp",
    "svg",
    "mp3",
    "mp4",
    "mov",
    "epub"
  ]);
  var isSensitiveKey = (key) => key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).some((word) => SENSITIVE_WORDS.has(word));
  var looksLikeSecret = (value) => value.length > 64 || /^eyJ[\w-]+\./.test(value) || /^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9_-]{32,}$/.test(value);
  function createUrlPolicy(keepQueryParams) {
    let redacted = 0;
    const sanitize = (source) => {
      const url = new URL(source.href);
      url.username = "";
      url.password = "";
      if (!keepQueryParams) {
        url.search = "";
      } else if (url.search) {
        const kept = new URLSearchParams();
        url.searchParams.forEach((value, key) => {
          if (isSensitiveKey(key) || looksLikeSecret(value)) {
            kept.append(key, "REDACTED");
            redacted++;
          } else {
            kept.append(key, value);
          }
        });
        url.search = kept.toString();
      }
      const fragment = url.hash.slice(1);
      if (fragment && (/[=&]/.test(fragment) || fragment.length > 80)) url.hash = "";
      return url.href;
    };
    const unsupported = { href: null, destination: "unsupported", fileType: null };
    const describe = (raw) => {
      if (!raw || !raw.trim()) return { href: null, destination: "none", fileType: null };
      let abs;
      try {
        abs = new URL(raw.trim(), document.baseURI);
      } catch {
        return unsupported;
      }
      switch (abs.protocol) {
        case "javascript:":
          return { href: null, destination: "script", fileType: null };
        case "mailto:":
          return abs.pathname ? { href: sanitize(abs), destination: "mailto", fileType: null } : unsupported;
        case "tel:": {
          if (!abs.pathname) return unsupported;
          let number = abs.pathname;
          try {
            number = decodeURIComponent(number);
          } catch {
          }
          return { href: "tel:" + number, destination: "tel", fileType: null };
        }
        case "http:":
        case "https:":
          break;
        default:
          return unsupported;
      }
      const samePage = abs.origin === location.origin && abs.pathname === location.pathname && abs.search === location.search;
      const destination = samePage ? "same-page" : abs.origin === location.origin ? "internal" : "external";
      const extension = /\.([a-z0-9]{2,5})$/i.exec(abs.pathname)?.[1]?.toLowerCase() ?? null;
      return {
        href: sanitize(abs),
        destination,
        fileType: extension && FILE_TYPES.has(extension) ? extension : null
      };
    };
    return { describe, sanitize, redactedCount: () => redacted };
  }

  // src/content/behavior-recorder.ts
  var WINDOW_MS = 1200;
  var MAX_OBSERVATIONS = 100;
  var MAX_ATTRIBUTE_OUTCOMES = 20;
  var DIALOG_SELECTOR = '[role="dialog"], [role="alertdialog"], dialog[open]';
  var ALERT_SELECTOR = '[role="alert"], [role="status"]';
  var INTERACTIVE_KINDS = /* @__PURE__ */ new Set(["link", "button", "widget", "form-control", "form"]);
  var EVENTS = ["click", "submit", "change"];
  var recording = false;
  var counter = 0;
  var pending = null;
  var observations = [];
  var urls = createUrlPolicy(true);
  var currentUrl = () => urls.sanitize(new URL(location.href));
  function interactiveAncestor(target) {
    let node = target instanceof Element ? target : null;
    while (node) {
      const info = getRoleInfo(node);
      const kind = info ? kindOf(node, info.role) : null;
      if (kind && INTERACTIVE_KINDS.has(kind)) return node;
      node = composedParent(node);
    }
    return null;
  }
  function absorb(records, into) {
    for (const record of records) {
      const target = record.target;
      if (target instanceof Element && target.closest(`[${OVERLAY_ATTR}]`)) continue;
      if (record.type === "attributes" && target instanceof Element && record.attributeName) {
        const attribute = record.attributeName;
        const to = target.getAttribute(attribute);
        const from = record.oldValue;
        const attributeOutcomes = into.outcomes.filter((o) => o.type === "attribute-changed").length;
        if (from !== to && attributeOutcomes < MAX_ATTRIBUTE_OUTCOMES) {
          into.outcomes.push({ type: "attribute-changed", elementId: idFor(target), attribute, from, to });
        }
      } else if (record.type === "childList") {
        into.added += record.addedNodes.length;
        into.removed += record.removedNodes.length;
        for (const node of Array.from(record.addedNodes)) {
          if (!(node instanceof Element)) continue;
          const dialog = node.matches(DIALOG_SELECTOR) ? node : node.querySelector(DIALOG_SELECTOR);
          if (dialog) into.outcomes.push({ type: "dialog-appeared", elementId: idFor(dialog) });
          const alert = node.matches(ALERT_SELECTOR) ? node : node.querySelector(ALERT_SELECTOR);
          if (alert) {
            into.outcomes.push({
              type: "alert-appeared",
              elementId: idFor(alert),
              role: alert.getAttribute("role") ?? "alert"
            });
          }
        }
      }
    }
  }
  function finalize(unloading = false) {
    const current = pending;
    if (!current) return;
    pending = null;
    clearTimeout(current.timer);
    absorb(current.observer.takeRecords(), current);
    current.observer.disconnect();
    const outcomes = current.outcomes;
    const endUrl = currentUrl();
    if (endUrl !== current.startUrl) outcomes.unshift({ type: "url-changed", from: current.startUrl, to: endUrl });
    if (current.added > 0 || current.removed > 0) {
      outcomes.push({ type: "nodes-changed", added: current.added, removed: current.removed });
    }
    if (unloading) outcomes.push({ type: "page-unloading" });
    if (outcomes.length === 0) outcomes.push({ type: "no-change-observed" });
    observations.push({
      observationId: current.observationId,
      at: new Date(current.startedAt).toISOString(),
      windowMs: Date.now() - current.startedAt,
      trigger: current.trigger,
      outcomes
    });
    if (observations.length > MAX_OBSERVATIONS) observations.shift();
  }
  function onEvent(event) {
    if (!recording) return;
    const type = event.type;
    if (type === "submit" && pending && Date.now() - pending.startedAt < 300) return;
    const element = interactiveAncestor(event.target);
    if (!element) return;
    finalize();
    counter++;
    const observer = new MutationObserver((records) => {
      if (pending) absorb(records, pending);
    });
    observer.observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: [...OBSERVED_ATTRIBUTES]
    });
    pending = {
      observationId: `o${counter}`,
      startedAt: Date.now(),
      startUrl: currentUrl(),
      trigger: { ref: refFor(element), eventType: type, isTrusted: event.isTrusted },
      outcomes: [],
      added: 0,
      removed: 0,
      observer,
      timer: window.setTimeout(() => finalize(), WINDOW_MS)
    };
  }
  var onPageHide = () => finalize(true);
  function startRecording() {
    if (recording) return true;
    recording = true;
    for (const type of EVENTS) document.addEventListener(type, onEvent, { capture: true, passive: true });
    window.addEventListener("pagehide", onPageHide);
    return true;
  }
  function stopRecording() {
    if (!recording) return false;
    recording = false;
    finalize();
    for (const type of EVENTS) document.removeEventListener(type, onEvent, { capture: true });
    window.removeEventListener("pagehide", onPageHide);
    return false;
  }
  var isRecording = () => recording;
  var readObservations = () => observations.slice();

  // src/schema/options.ts
  var DEFAULT_CAPTURE_OPTIONS = {
    includeControlState: false,
    keepQueryParams: true,
    limits: {
      landmark: 100,
      heading: 300,
      link: 400,
      button: 150,
      "form-control": 120,
      form: 30,
      widget: 150,
      dialog: 20,
      container: 150,
      frame: 30
    },
    viewportExtra: 100,
    maxNameLength: 200,
    maxDescriptionLength: 200,
    timeBudgetMs: 2500,
    observerTimeoutMs: 800
  };

  // src/content/containers.ts
  var LIST_LIKE = /* @__PURE__ */ new Set(["list", "menu", "menubar", "tablist", "toolbar", "tree", "radiogroup"]);
  function containerDetails(el, role) {
    const tag = el.tagName.toLowerCase();
    let itemCount = null;
    let table = null;
    if (LIST_LIKE.has(role)) {
      itemCount = tag === "ul" || tag === "ol" || tag === "menu" ? Array.from(el.children).filter((child) => child.tagName === "LI").length : el.children.length;
      if (itemCount === 0) return null;
    }
    if (role === "table" || role === "grid") {
      if (el instanceof HTMLTableElement) {
        const rowCount = el.rows.length;
        if (rowCount === 0) return null;
        const headerRow = el.tHead?.rows[0] ?? el.rows[0];
        const headerCells = headerRow ? Array.from(headerRow.cells) : [];
        const columnHeaders = headerCells.filter((cell) => cell.tagName === "TH").slice(0, 20).map((cell) => clipText(clean(contentText(cell)), 60).text).filter((text) => text.length > 0);
        let columnCount = 0;
        for (const row of Array.from(el.rows).slice(0, 3)) columnCount = Math.max(columnCount, row.cells.length);
        table = { rowCount, columnCount, columnHeaders };
      } else {
        const rows = Number(el.getAttribute("aria-rowcount"));
        const cols = Number(el.getAttribute("aria-colcount"));
        if (rows > 0 || cols > 0) table = { rowCount: rows > 0 ? rows : 0, columnCount: cols > 0 ? cols : 0, columnHeaders: [] };
      }
    }
    const ariaLive = el.getAttribute("aria-live");
    const live = role === "alert" ? "assertive" : role === "status" || role === "log" ? "polite" : ariaLive === "assertive" || ariaLive === "polite" ? ariaLive : null;
    return { itemCount, table, live };
  }

  // src/content/forms.ts
  var toNumber = (value) => {
    if (value === null || value.trim() === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  };
  var EMPTY_VALIDATION = {
    pattern: null,
    minLength: null,
    maxLength: null,
    min: null,
    max: null,
    step: null,
    multiple: false,
    accept: null
  };
  function validationRulesOf(el) {
    return {
      pattern: el.getAttribute("pattern"),
      minLength: toNumber(el.getAttribute("minlength")),
      maxLength: toNumber(el.getAttribute("maxlength")),
      min: el.getAttribute("min"),
      max: el.getAttribute("max"),
      step: el.getAttribute("step"),
      multiple: el.hasAttribute("multiple"),
      accept: el.getAttribute("accept")
    };
  }
  function optionCountOf(el) {
    if (el instanceof HTMLSelectElement) return el.options.length;
    if (el instanceof HTMLInputElement && el.list) return el.list.options.length;
    return null;
  }
  function groupNameOf(el, role, maxLength) {
    if (role !== "radio" && role !== "checkbox") return null;
    let node = el.parentElement;
    for (let depth = 0; node && depth < 6; depth++, node = node.parentElement) {
      const groupRole = node.getAttribute("role");
      if (node.tagName === "FIELDSET" || groupRole === "group" || groupRole === "radiogroup") {
        const name = accessibleName(node, { kind: "container", role: "group" }, maxLength).text;
        if (name) return name;
      }
    }
    return null;
  }
  function formOwnerOf(el) {
    const native = el.form;
    if (native) return native;
    if (el.hasAttribute("form")) return null;
    return el.closest("form");
  }
  function formAttributes(form, urls2) {
    const rawMethod = (form.getAttribute("method") ?? "get").trim().toLowerCase();
    const method = rawMethod === "post" || rawMethod === "dialog" ? rawMethod : "get";
    const rawAction = form.getAttribute("action");
    const action = urls2.describe(rawAction !== null && rawAction.trim() !== "" ? rawAction : location.href).href;
    return { action, method, noValidate: form.hasAttribute("novalidate") };
  }

  // src/content/states.ts
  var toBool = (value) => value === "true" ? true : value === "false" ? false : null;
  var toTriState = (value) => value === "mixed" ? "mixed" : toBool(value);
  var CHECKABLE_ROLES = /* @__PURE__ */ new Set(["checkbox", "radio", "switch", "menuitemcheckbox", "menuitemradio"]);
  function deepActiveElement() {
    let active = document.activeElement;
    while (active && active.shadowRoot && active.shadowRoot.activeElement) {
      active = active.shadowRoot.activeElement;
    }
    return active;
  }
  function readStates(el, role, kind, includeControlState) {
    const tag = el.tagName.toLowerCase();
    let expanded = toBool(el.getAttribute("aria-expanded"));
    if (expanded === null && tag === "summary" && el.parentElement?.tagName === "DETAILS") {
      expanded = el.parentElement.open;
    }
    let checked = null;
    if (includeControlState && CHECKABLE_ROLES.has(role)) {
      checked = tag === "input" && (el.type === "checkbox" || el.type === "radio") ? el.checked : toTriState(el.getAttribute("aria-checked"));
    }
    const current = el.getAttribute("aria-current");
    const popup = el.getAttribute("aria-haspopup");
    const field = el;
    let disabled = el.getAttribute("aria-disabled") === "true";
    try {
      disabled = disabled || el.matches(":disabled");
    } catch {
    }
    const invalid = el.getAttribute("aria-invalid");
    return {
      disabled,
      expanded,
      selected: role === "tab" ? toBool(el.getAttribute("aria-selected")) : null,
      pressed: kind === "button" || role === "button" ? toTriState(el.getAttribute("aria-pressed")) : null,
      checked,
      current: current && current !== "false" ? current : null,
      required: field.required === true || el.getAttribute("aria-required") === "true",
      readOnly: field.readOnly === true || el.getAttribute("aria-readonly") === "true",
      invalid: invalid === "true" || invalid === "grammar" || invalid === "spelling",
      busy: el.getAttribute("aria-busy") === "true",
      hasPopup: popup && popup !== "false" ? popup : null,
      focused: deepActiveElement() === el
    };
  }

  // src/content/visibility.ts
  function renderedRect(el) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return null;
    const check = el.checkVisibility;
    if (typeof check === "function") {
      if (!check.call(el, { checkOpacity: true, checkVisibilityCSS: true })) return null;
    } else {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") return null;
    }
    return rect;
  }
  function reallyVisible(record) {
    if (!record.isIntersecting) return false;
    const own = record.boundingClientRect;
    if (own.width === 0 || own.height === 0) return true;
    return record.intersectionRect.width > 0 && record.intersectionRect.height > 0;
  }
  function measureVisibility(entries, timeoutMs) {
    const inView = /* @__PURE__ */ new Set();
    const unclipped = /* @__PURE__ */ new Set();
    const rectFallback = () => {
      for (const { el, rect } of entries) {
        unclipped.add(el);
        if (rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth) {
          inView.add(el);
        }
      }
      return { inView, unclipped, reliable: false };
    };
    if (entries.length === 0) return Promise.resolve({ inView, unclipped, reliable: true });
    if (typeof IntersectionObserver === "undefined") return Promise.resolve(rectFallback());
    return new Promise((resolve) => {
      const total = entries.length;
      const reportedView = /* @__PURE__ */ new Set();
      const reportedWide = /* @__PURE__ */ new Set();
      let finished = false;
      const finish = (reliable) => {
        if (finished) return;
        finished = true;
        viewObserver.disconnect();
        wideObserver.disconnect();
        clearTimeout(timer);
        if (reliable) resolve({ inView, unclipped, reliable: true });
        else {
          inView.clear();
          unclipped.clear();
          resolve(rectFallback());
        }
      };
      const viewObserver = new IntersectionObserver(
        (records) => {
          for (const record of records) {
            reportedView.add(record.target);
            if (reallyVisible(record)) inView.add(record.target);
          }
          if (reportedView.size >= total && reportedWide.size >= total) finish(true);
        },
        { threshold: 0 }
      );
      const wideObserver = new IntersectionObserver(
        (records) => {
          for (const record of records) {
            reportedWide.add(record.target);
            if (reallyVisible(record)) unclipped.add(record.target);
          }
          if (reportedView.size >= total && reportedWide.size >= total) finish(true);
        },
        { rootMargin: "100000px", threshold: 0 }
      );
      const timer = setTimeout(() => finish(false), timeoutMs);
      for (const { el } of entries) {
        viewObserver.observe(el);
        wideObserver.observe(el);
      }
    });
  }
  function boxOf(rect, scrollX, scrollY) {
    return {
      x: Math.round(rect.left + scrollX),
      y: Math.round(rect.top + scrollY),
      width: Math.round(rect.width),
      height: Math.round(rect.height)
    };
  }
  function readViewport() {
    const doc = document.documentElement;
    const body = document.body;
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      scrollX: Math.round(window.scrollX),
      scrollY: Math.round(window.scrollY),
      documentWidth: Math.max(doc.scrollWidth, body?.scrollWidth ?? 0),
      documentHeight: Math.max(doc.scrollHeight, body?.scrollHeight ?? 0),
      devicePixelRatio: window.devicePixelRatio
    };
  }

  // src/content/capture.ts
  var zeroCounts = () => ({
    landmark: 0,
    heading: 0,
    link: 0,
    button: 0,
    "form-control": 0,
    form: 0,
    widget: 0,
    dialog: 0,
    container: 0,
    frame: 0
  });
  function scriptOf(code) {
    if (code >= 2304 && code <= 2431) return "devanagari";
    if (code >= 65 && code <= 90 || code >= 97 && code <= 122 || code >= 192 && code <= 591) return "latin";
    if (code >= 1536 && code <= 1791 || code >= 1872 && code <= 1919) return "arabic";
    if (code >= 1024 && code <= 1279) return "cyrillic";
    if (code >= 12352 && code <= 12543 || code >= 13312 && code <= 40959 || code >= 44032 && code <= 55215) {
      return "cjk";
    }
    return null;
  }
  function dominantScript(samples) {
    const text = samples.join(" ").slice(0, 6e3);
    const counts = /* @__PURE__ */ new Map();
    for (let i = 0; i < text.length; i++) {
      const script = scriptOf(text.charCodeAt(i));
      if (script) counts.set(script, (counts.get(script) ?? 0) + 1);
    }
    let best = null;
    let bestCount = 0;
    for (const [script, count] of counts) {
      if (count > bestCount) {
        best = script;
        bestCount = count;
      }
    }
    return best;
  }
  function isModal(el) {
    if (el.getAttribute("aria-modal") === "true") return true;
    try {
      return el.tagName === "DIALOG" && el.matches(":modal");
    } catch {
      return false;
    }
  }
  async function captureSnapshot(partial = {}) {
    const started = performance.now();
    const opts = {
      ...DEFAULT_CAPTURE_OPTIONS,
      ...partial,
      limits: { ...DEFAULT_CAPTURE_OPTIONS.limits, ...partial.limits ?? {} }
    };
    const session = beginSnapshot();
    const urls2 = createUrlPolicy(opts.keepQueryParams);
    const walk = collectCandidates();
    const viewport = readViewport();
    const rendered = [];
    let notRendered = 0;
    for (const el of walk.candidates) {
      const rect = renderedRect(el);
      if (rect) rendered.push({ el, rect });
      else notRendered++;
    }
    const measured = await measureVisibility(rendered, opts.observerTimeoutMs);
    const elements = [];
    const emitted = /* @__PURE__ */ new Map();
    const pendingOwners = [];
    const nameSamples = [];
    const discovered = zeroCounts();
    const kept = zeroCounts();
    const extra = zeroCounts();
    let truncatedNames = 0;
    let errors = 0;
    let firstError = null;
    let timedOut = false;
    const take = (kind, inView) => {
      discovered[kind]++;
      if (kept[kind] < opts.limits[kind]) {
        kept[kind]++;
        return true;
      }
      if (inView && extra[kind] < opts.viewportExtra) {
        extra[kind]++;
        kept[kind]++;
        return true;
      }
      return false;
    };
    const nearestCaptured = (el) => {
      let node = composedParent(el);
      while (node) {
        const hit = emitted.get(node);
        if (hit) return hit;
        node = composedParent(node);
      }
      return null;
    };
    const processElement = (el, rect) => {
      const info = getRoleInfo(el);
      if (!info) return;
      const kind = kindOf(el, info.role);
      if (!kind) return;
      const tag = el.tagName.toLowerCase();
      const inView = measured.inView.has(el);
      const unclipped = measured.unclipped.has(el);
      const nameResult = accessibleName(el, { kind, role: info.role }, opts.maxNameLength);
      if (kind === "heading" && !nameResult.text) return;
      if (kind === "landmark" && (info.role === "region" || info.role === "form") && !nameResult.text) return;
      let container = null;
      if (kind === "container") {
        container = containerDetails(el, info.role);
        if (!container) return;
      }
      if (!take(kind, inView)) return;
      const parent = nearestCaptured(el);
      const href = kind === "link" ? hrefAttribute(el) : null;
      const states = readStates(el, info.role, kind, opts.includeControlState);
      const base = {
        id: idFor(el),
        order: elements.length,
        parentId: parent?.id ?? null,
        depth: parent ? parent.depth + 1 : 0,
        tag,
        role: info.role,
        roleSource: info.source,
        locator: locatorFor(el, fingerprintOf(info.role, nameResult.text, href)),
        geometry: {
          box: boxOf(rect, viewport.scrollX, viewport.scrollY),
          visibility: unclipped ? "visible" : "clipped",
          inViewport: inView && unclipped
        },
        states,
        relations: {
          controlsDomIds: (el.getAttribute("aria-controls") ?? "").split(/\s+/).filter(Boolean),
          controls: []
        },
        name: { text: nameResult.text, source: nameResult.source, truncated: nameResult.truncated },
        description: accessibleDescription(el, {
          maxLength: opts.maxDescriptionLength,
          nameCameFromTitle: nameResult.source === "title",
          // Error text next to an invalid field often quotes what the user typed.
          withhold: kind === "form-control" && states.invalid
        })
      };
      if (nameResult.truncated) truncatedNames++;
      if (nameResult.text && (kind === "heading" || kind === "link" || kind === "button")) {
        nameSamples.push(nameResult.text);
      }
      let raw;
      switch (kind) {
        case "heading": {
          const level = Number(el.getAttribute("aria-level")) || Number(/^h([1-6])$/.exec(tag)?.[1]) || 2;
          raw = { ...base, kind, level };
          break;
        }
        case "landmark":
          raw = { ...base, kind };
          break;
        case "link": {
          const url = urls2.describe(href);
          raw = {
            ...base,
            kind,
            href: url.href,
            destination: url.destination,
            fileType: url.fileType,
            target: el.getAttribute("target"),
            rel: el.getAttribute("rel"),
            download: el.hasAttribute("download"),
            contains: contentHints(el)
          };
          break;
        }
        case "button": {
          const owner = formOwnerOf(el);
          let type = null;
          if (tag === "button" || tag === "input") {
            const declared = el.type;
            type = declared === "image" ? "submit" : declared;
            if (type === "submit" && !owner) type = "button";
          }
          const button = { ...base, kind, type, formId: null, contains: contentHints(el) };
          pendingOwners.push({ raw: button, owner });
          raw = button;
          break;
        }
        case "form-control": {
          const native = isNativeControl(el);
          const control = {
            ...base,
            kind,
            native,
            inputType: tag === "input" ? el.type : null,
            formId: null,
            placeholder: clipText(clean(el.getAttribute("placeholder")), opts.maxNameLength).text || null,
            autocomplete: clean(el.getAttribute("autocomplete")) || null,
            validation: native ? validationRulesOf(el) : EMPTY_VALIDATION,
            groupName: groupNameOf(el, info.role, opts.maxNameLength),
            optionCount: optionCountOf(el),
            nameMayReflectValue: nameResult.mayReflectValue
          };
          pendingOwners.push({ raw: control, owner: formOwnerOf(el) });
          raw = control;
          break;
        }
        case "form":
          raw = { ...base, kind, ...formAttributes(el, urls2), fieldIds: [], submitIds: [] };
          break;
        case "widget":
          raw = { ...base, kind };
          break;
        case "dialog":
          raw = { ...base, kind, modal: isModal(el) };
          break;
        case "container": {
          const details = container;
          raw = { ...base, kind, itemCount: details.itemCount, table: details.table, live: details.live };
          break;
        }
        case "frame": {
          let accessible = false;
          try {
            accessible = el.contentDocument !== null;
          } catch {
            accessible = false;
          }
          raw = {
            ...base,
            kind,
            src: urls2.describe(el.getAttribute("src")).href,
            title: clipText(clean(el.getAttribute("title")), opts.maxNameLength).text || null,
            accessible
          };
          break;
        }
      }
      elements.push(raw);
      emitted.set(el, raw);
    };
    for (let i = 0; i < rendered.length; i++) {
      if (i % 25 === 0 && performance.now() - started > opts.timeBudgetMs) {
        timedOut = true;
        break;
      }
      const entry = rendered[i];
      try {
        processElement(entry.el, entry.rect);
      } catch (error) {
        errors++;
        if (!firstError) firstError = (error instanceof Error ? error.message : String(error)).slice(0, 160);
      }
    }
    for (const { raw, owner } of pendingOwners) {
      const form = owner ? emitted.get(owner) : void 0;
      if (!form || form.kind !== "form") continue;
      raw.formId = form.id;
      if (raw.kind === "form-control") form.fieldIds.push(raw.id);
      else if (raw.type === "submit") form.submitIds.push(raw.id);
    }
    const byDomId = /* @__PURE__ */ new Map();
    for (const element of elements) {
      if (element.locator.domId && !byDomId.has(element.locator.domId)) byDomId.set(element.locator.domId, element.id);
    }
    for (const element of elements) {
      for (const domId of element.relations.controlsDomIds) {
        const target = byDomId.get(domId);
        if (target) element.relations.controls.push(target);
      }
    }
    const pageUrl = new URL(location.href);
    const relLinks = [];
    for (const link of Array.from(document.querySelectorAll("link[rel][href]")).slice(0, 40)) {
      const rels = (link.getAttribute("rel") ?? "").toLowerCase().split(/\s+/);
      for (const rel of ["canonical", "next", "prev"]) {
        if (!rels.includes(rel) || relLinks.length >= 6) continue;
        const href = urls2.describe(link.getAttribute("href")).href;
        if (href) relLinks.push({ rel, href });
      }
    }
    const focused = deepActiveElement();
    const page = {
      title: clipText(clean(document.title), opts.maxNameLength).text,
      url: urls2.sanitize(pageUrl),
      origin: pageUrl.origin,
      pathname: pageUrl.pathname,
      lang: document.documentElement.lang || null,
      dir: document.documentElement.dir || null,
      description: clipText(clean(document.querySelector('meta[name="description"]')?.getAttribute("content")), opts.maxDescriptionLength).text || null,
      readyState: document.readyState,
      visibilityState: document.visibilityState === "hidden" ? "hidden" : "visible",
      dominantScript: dominantScript(nameSamples),
      canonicalUrl: relLinks.find((link) => link.rel === "canonical")?.href ?? null,
      relLinks,
      focusedElementId: focused ? emitted.get(focused)?.id ?? null : null
    };
    const byKind = {};
    for (const kind of ELEMENT_KINDS) {
      const total = discovered[kind];
      const got = kept[kind];
      const reason = total > got ? "item-limit" : timedOut ? "time-limit" : errors > 0 ? "error" : "none";
      byKind[kind] = {
        discovered: total,
        extracted: got,
        limit: opts.limits[kind],
        truncated: reason !== "none",
        reason
      };
    }
    const diagnostics = [];
    const note = (code, count, message) => {
      if (count > 0) diagnostics.push({ code, count, message });
    };
    note("names-truncated", truncatedNames, `Names cut at ${opts.maxNameLength} characters.`);
    note("url-params-redacted", urls2.redactedCount(), "Secret-looking URL parameter values were replaced with REDACTED.");
    note("time-limit", timedOut ? 1 : 0, `Capture stopped at the ${opts.timeBudgetMs}ms budget; later elements are missing.`);
    note("element-errors", errors, firstError ?? "Some elements could not be read.");
    note("visibility-fallback", measured.reliable ? 0 : 1, "IntersectionObserver unavailable or timed out; clipping by ancestors was not detected.");
    note("frames-not-inspected", walk.frames, "iframe contents are not inspected.");
    return {
      schemaVersion: SCHEMA_VERSION,
      layer: "raw",
      session,
      capturedAt: (/* @__PURE__ */ new Date()).toISOString(),
      extractor: { name: "boetheia-inspector", version: EXTRACTOR_VERSION },
      page,
      viewport,
      elements,
      coverage: {
        byKind,
        domNodesVisited: walk.domNodesVisited,
        excluded: { hiddenSubtrees: walk.hiddenSubtrees, notRendered },
        frames: { found: walk.frames, inspected: 0 },
        openShadowRoots: walk.openShadowRoots,
        durationMs: Math.round(performance.now() - started),
        limitations: [...KNOWN_LIMITATIONS]
      },
      diagnostics
    };
  }

  // src/content/highlight.ts
  var AUTO_CLEAR_MS = 8e3;
  var host = null;
  var teardown = null;
  function clearHighlight() {
    teardown?.();
    teardown = null;
    host?.remove();
    host = null;
  }
  function highlight(ref) {
    clearHighlight();
    const resolution = resolveElement(ref);
    const target = resolution.element;
    if (!target) return { found: false, method: null, ambiguous: resolution.ambiguous };
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ block: "center", inline: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
    host = document.createElement("div");
    host.setAttribute(OVERLAY_ATTR, "");
    host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647;";
    const shadow = host.attachShadow({ mode: "closed" });
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;box-sizing:border-box;border:3px solid #ff5a1f;border-radius:6px;box-shadow:0 0 0 4px rgba(255,90,31,.25);transition:all .12s ease-out;";
    shadow.append(box);
    document.documentElement.append(host);
    let frame = 0;
    const place = () => {
      frame = 0;
      const rect = target.getBoundingClientRect();
      box.style.left = `${rect.left - 4}px`;
      box.style.top = `${rect.top - 4}px`;
      box.style.width = `${rect.width + 8}px`;
      box.style.height = `${rect.height + 8}px`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    place();
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    const timer = window.setTimeout(clearHighlight, AUTO_CLEAR_MS);
    teardown = () => {
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      clearTimeout(timer);
      if (frame) cancelAnimationFrame(frame);
    };
    return { found: true, method: resolution.method, ambiguous: false };
  }

  // src/content/index.ts
  var handlers = {
    PING: () => ({
      documentId: currentDocumentId(),
      extractorVersion: EXTRACTOR_VERSION,
      recording: isRecording()
    }),
    CAPTURE: (request) => captureSnapshot(request.options),
    RECORDING_START: () => ({ recording: startRecording() }),
    RECORDING_STOP: () => ({ recording: stopRecording() }),
    RECORDING_READ: () => readObservations(),
    HIGHLIGHT: (request) => highlight(request.ref),
    HIGHLIGHT_CLEAR: () => {
      clearHighlight();
      return { cleared: true };
    }
  };
  var marker = globalThis;
  if (!marker.__boetheiaContentLoaded) {
    marker.__boetheiaContentLoaded = true;
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (sender.id !== chrome.runtime.id || !isContentRequest(message)) return false;
      const run = handlers[message.type];
      Promise.resolve().then(() => run(message)).then(
        (data) => sendResponse({ ok: true, data }),
        (error) => sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : String(error)
        })
      );
      return true;
    });
  }
})();
//# sourceMappingURL=content.js.map
