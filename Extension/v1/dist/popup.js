<<<<<<< HEAD
"use strict";
(() => {
  // src/normalize/normalize.ts
  var GENERIC_LABELS = /* @__PURE__ */ new Set([
    "click here",
    "here",
    "more",
    "read more",
    "learn more",
    "details",
    "view",
    "view more",
    "download",
    "next",
    "previous",
    "prev",
    "submit",
    "go",
    "ok",
    "link",
    "\u0925\u092A \u0939\u0947\u0930\u094D\u0928\u0941\u0939\u094B\u0938\u094D",
    "\u0925\u092A",
    "\u0921\u093E\u0909\u0928\u0932\u094B\u0921",
    "\u0935\u093F\u0935\u0930\u0923",
    "\u092F\u0939\u093E\u0901 \u0915\u094D\u0932\u093F\u0915 \u0917\u0930\u094D\u0928\u0941\u0939\u094B\u0938\u094D"
  ]);
  var SUSPICIOUS_PREFIX = /^(none|null|undefined|nan)\b/i;
  function availabilityOf(element, raw) {
    if (element.states.disabled) return { availability: "disabled", screensAway: null };
    if (element.geometry.visibility === "clipped") return { availability: "hidden-until-revealed", screensAway: null };
    if (element.geometry.inViewport) return { availability: "in-view", screensAway: null };
    const { box } = element.geometry;
    const { scrollY, height } = raw.viewport;
    if (box.y + box.height <= scrollY) {
      return { availability: "scroll-up", screensAway: round1((scrollY - (box.y + box.height)) / height) };
    }
    if (box.y >= scrollY + height) {
      return { availability: "scroll-down", screensAway: round1((box.y - (scrollY + height)) / height) };
    }
    return { availability: "scroll-sideways", screensAway: null };
  }
  var round1 = (n) => Math.round(n * 10) / 10;
  function normalize(raw, structure) {
    const elements = [];
    for (const element of raw.elements) {
      const ctx = structure.elementContext[element.id];
      const { availability, screensAway } = availabilityOf(element, raw);
      let label = element.name.text;
      let quality = "good";
      let hint = null;
      if (element.kind === "form-control" && element.nameMayReflectValue) {
        label = "";
        quality = "withheld";
        hint = "custom control (name may contain the current selection)";
      } else if (!label) {
        quality = "empty";
        if ((element.kind === "link" || element.kind === "button") && element.contains.hasImage) hint = "image";
        else if ((element.kind === "link" || element.kind === "button") && element.contains.hasSvg) hint = "icon";
      } else if (SUSPICIOUS_PREFIX.test(label)) {
        quality = "suspicious";
      } else if (element.name.truncated) {
        quality = "truncated";
      } else if (GENERIC_LABELS.has(label.trim().toLowerCase())) {
        quality = "generic";
      }
      elements.push({
        id: element.id,
        kind: element.kind,
        role: element.role,
        label,
        labelQuality: quality,
        labelHint: hint,
        ambiguous: false,
        disambiguator: null,
        duplicateGroup: null,
        duplicateOf: null,
        availability,
        screensAway,
        sectionId: ctx?.sectionId ?? null,
        sectionPath: ctx?.sectionPath ?? []
      });
    }
    const rawById = new Map(raw.elements.map((e) => [e.id, e]));
    const groups = /* @__PURE__ */ new Map();
    let groupCounter = 0;
    for (const item of elements) {
      const source = rawById.get(item.id);
      if (!source || source.kind !== "link" || !source.href || !item.label) continue;
      const key = `${item.label.toLowerCase()}${source.href}`;
      const first = groups.get(key);
      if (first === void 0) {
        groups.set(key, item.id);
      } else {
        const firstItem = elements.find((e) => e.id === first);
        if (firstItem && !firstItem.duplicateGroup) firstItem.duplicateGroup = `g${++groupCounter}`;
        item.duplicateGroup = firstItem?.duplicateGroup ?? null;
        item.duplicateOf = first;
      }
    }
    const lookalikes = /* @__PURE__ */ new Map();
    for (const item of elements) {
      if (!item.label || item.duplicateOf) continue;
      const key = `${item.kind}${item.role}${item.label.toLowerCase()}`;
      (lookalikes.get(key) ?? lookalikes.set(key, []).get(key))?.push(item);
    }
    for (const group of lookalikes.values()) {
      if (group.length < 2) continue;
      for (const item of group) {
        item.ambiguous = true;
        item.disambiguator = item.sectionPath.length > 0 ? item.sectionPath.join(" \u203A ") : null;
      }
    }
    for (const item of elements) {
      if (item.labelQuality === "generic" && !item.disambiguator && item.sectionPath.length > 0) {
        item.disambiguator = item.sectionPath.join(" \u203A ");
      }
    }
    return { elements, byId: Object.fromEntries(elements.map((e) => [e.id, e])) };
  }

  // src/normalize/redact.ts
  var DEFAULT_REDACTION = {
    maskEmails: true,
    maskPhoneNumbers: true,
    terms: []
  };
  var EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
  var PHONE = /(?<![\w])\+?[0-9\u0966-\u096F][0-9\u0966-\u096F\s().-]{6,}[0-9\u0966-\u096F](?![\w])/g;
  var escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function createRedactor(config) {
    const terms = config.terms.map((t) => t.trim()).filter((t) => t.length >= 2);
    const termPattern = terms.length > 0 ? new RegExp(terms.map(escapeRegExp).join("|"), "gi") : null;
    return (text) => {
      let out = text;
      if (termPattern) out = out.replace(termPattern, "[redacted]");
      if (config.maskEmails) out = out.replace(EMAIL, "[email]");
      if (config.maskPhoneNumbers) out = out.replace(PHONE, "[phone]");
      return out;
    };
  }

  // src/ai/context-builder.ts
  var DEFAULT_CONTEXT_OPTIONS = {
    maxElements: 250,
    maxSections: 150,
    maxLabelLength: 90,
    maxObserved: 5,
    redaction: DEFAULT_REDACTION
  };
  var KIND_SCORE = {
    dialog: 100,
    "form-control": 80,
    button: 70,
    form: 60,
    widget: 60,
    container: 40,
    link: 30,
    frame: 20,
    heading: 0,
    landmark: 0
  };
  var isPrintable = (element) => {
    if (element.kind === "heading" || element.kind === "landmark" || element.kind === "dialog") return false;
    if (element.kind === "container") return element.table !== null || element.live !== null || element.role === "tabpanel";
    return true;
  };
  function buildLLMContext(layers, partial = {}) {
    const options = { ...DEFAULT_CONTEXT_OPTIONS, ...partial };
    const { raw, structure, behavior } = layers;
    const redact = createRedactor(options.redaction);
    const view = normalize(raw, structure);
    const rawById = new Map(raw.elements.map((element) => [element.id, element]));
    const shorten = (value) => value.length > options.maxLabelLength ? value.slice(0, options.maxLabelLength - 1) + "\u2026" : value;
    const safe = (value) => redact(shorten(value));
    const validElementIds = /* @__PURE__ */ new Set();
    const validSectionIds = /* @__PURE__ */ new Set();
    const candidates = raw.elements.filter((element) => isPrintable(element) && !view.byId[element.id]?.duplicateOf);
    const scored = candidates.map((element) => ({
      id: element.id,
      score: KIND_SCORE[element.kind] + (element.geometry.inViewport ? 50 : 0) + (element.states.focused ? 20 : 0) + (element.states.disabled ? -10 : 0),
      order: element.order
    })).sort((a, b) => b.score - a.score || a.order - b.order);
    const included = new Set(scored.slice(0, options.maxElements).map((entry) => entry.id));
    for (const id of [...included]) {
      const element = rawById.get(id);
      if (element?.kind !== "form-control" || !element.formId) continue;
      included.add(element.formId);
      const form = rawById.get(element.formId);
      if (form?.kind === "form") for (const submitId of form.submitIds) included.add(submitId);
    }
    const shown = (ids) => ids.filter((id) => included.has(id));
    const availabilityWord = (item) => {
      const word = {
        "in-view": "in-view",
        "scroll-down": `below:${item.screensAway ?? "?"}`,
        "scroll-up": `above:${item.screensAway ?? "?"}`,
        "scroll-sideways": "off-side",
        "hidden-until-revealed": "hidden-until-revealed",
        disabled: "disabled"
      };
      return word[item.availability];
    };
    const linkTarget = (element) => {
      if (!element.href) return element.destination === "script" ? "(script action)" : "(no destination)";
      try {
        const url = new URL(element.href);
        switch (element.destination) {
          case "internal":
            return redact(url.pathname + url.search + url.hash);
          case "same-page":
            return url.hash || "this page";
          case "external":
            return redact(url.origin + url.pathname);
          default:
            return redact(element.href);
        }
      } catch {
        return redact(element.href);
      }
    };
    const stateWords = (element) => {
      const s = element.states;
      const words = [];
      if (s.expanded !== null) words.push(s.expanded ? "expanded" : "collapsed");
      if (s.hasPopup) words.push(`popup=${s.hasPopup}`);
      if (s.current) words.push(`current=${s.current}`);
      if (s.selected !== null) words.push(s.selected ? "selected" : "not-selected");
      if (s.pressed !== null) words.push(`pressed=${s.pressed}`);
      if (s.checked !== null) words.push(`checked=${s.checked}`);
      if (s.required) words.push("required");
      if (s.readOnly) words.push("read-only");
      if (s.invalid) words.push("invalid");
      if (s.busy) words.push("busy");
      if (s.focused) words.push("focused");
      return words;
    };
    const describe = (element) => {
      const item = view.byId[element.id];
      const label = item.label ? `"${safe(item.label)}"` : item.labelHint ? `(unnamed ${item.labelHint})` : "(unnamed)";
      const parts = [];
      switch (element.kind) {
        case "link": {
          parts.push(`${element.id} link ${label}`, `\u2192 ${linkTarget(element)}`);
          if (element.fileType) parts.push(`file:${element.fileType}`);
          if (element.target === "_blank") parts.push("new-tab");
          break;
        }
        case "button":
          parts.push(`${element.id} button ${label}`);
          if (element.type === "submit" && element.formId && included.has(element.formId)) parts.push(`submits ${element.formId}`);
          break;
        case "form-control": {
          const type = element.inputType && element.inputType !== element.role ? ` type=${element.inputType}` : "";
          parts.push(`${element.id} ${element.role}${type} ${label}`);
          if (element.groupName) parts.push(`group "${safe(element.groupName)}"`);
          if (element.placeholder && element.placeholder !== element.name.text) parts.push(`placeholder "${safe(element.placeholder)}"`);
          if (element.optionCount !== null) parts.push(`${element.optionCount} options`);
          const v = element.validation;
          if (v.pattern) parts.push(`pattern=${v.pattern}`);
          if (v.minLength !== null) parts.push(`minlength=${v.minLength}`);
          if (v.maxLength !== null) parts.push(`maxlength=${v.maxLength}`);
          if (v.min !== null) parts.push(`min=${v.min}`);
          if (v.max !== null) parts.push(`max=${v.max}`);
          if (element.formId && included.has(element.formId)) parts.push(`in ${element.formId}`);
          break;
        }
        case "form":
          parts.push(
            `${element.id} form${element.name.text ? ` "${safe(element.name.text)}"` : ""}`,
            `${element.method.toUpperCase()} ${element.action ? safeAction(element.action) : "(no action)"}`,
            `fields ${shown(element.fieldIds).join(",") || "none"}${element.fieldIds.length > shown(element.fieldIds).length ? ` (+${element.fieldIds.length - shown(element.fieldIds).length} not shown)` : ""}`,
            `submit ${shown(element.submitIds).join(",") || "none"}`
          );
          break;
        case "widget":
          parts.push(`${element.id} ${element.role} ${label}`);
          if (shown(element.relations.controls).length > 0) parts.push(`controls ${shown(element.relations.controls).join(",")}`);
          break;
        case "frame":
          parts.push(`${element.id} frame ${label}`, "contents not inspected");
          break;
        case "container":
          if (element.table) {
            const t = element.table;
            parts.push(`${element.id} table ${t.rowCount} rows \xD7 ${t.columnCount} cols`);
            if (t.columnHeaders.length > 0) parts.push(`columns: ${t.columnHeaders.map(safe).join(" | ")}`);
          } else if (element.live) {
            parts.push(`${element.id} ${element.role}`, `live=${element.live}`, "text not captured");
          } else {
            parts.push(`${element.id} ${element.role} ${label}`);
          }
          break;
        default:
          parts.push(`${element.id} ${element.kind} ${label}`);
      }
      parts.push(...stateWords(element));
      const availability = availabilityWord(item);
      if (availability && availability !== "disabled") parts.push(availability);
      if (item.labelQuality === "truncated") parts.push("label-truncated");
      if (item.labelQuality === "suspicious") parts.push("label-looks-odd");
      if (item.disambiguator) parts.push(`in: ${safe(item.disambiguator)}`);
      if (element.description && element.kind !== "form") parts.push(`hint "${safe(element.description.text)}"`);
      const duplicates = raw.elements.filter((other) => view.byId[other.id]?.duplicateOf === element.id).map((d) => d.id);
      if (duplicates.length > 0) parts.push(`also ${duplicates.slice(0, 4).join(",")}${duplicates.length > 4 ? ` +${duplicates.length - 4}` : ""}`);
      validElementIds.add(element.id);
      for (const d of duplicates) validElementIds.add(d);
      return parts.join(" \xB7 ");
    };
    const safeAction = (action) => {
      try {
        const url = new URL(action);
        return redact(url.origin === new URL(raw.page.url).origin ? url.pathname + url.search : url.origin + url.pathname);
      } catch {
        return redact(action);
      }
    };
    const lines = [];
    const sectionById = new Map(structure.sections.map((section) => [section.id, section]));
    let sectionBudget = options.maxSections;
    let sectionsSkipped = 0;
    const sectionHeader = (section) => {
      const owner = section.headingId ?? section.scopeElementId;
      const element = owner ? rawById.get(owner) : void 0;
      if (owner) validElementIds.add(owner);
      validSectionIds.add(section.id);
      const where = element && view.byId[element.id] ? availabilityWord(view.byId[element.id]) : null;
      const suffix = [owner ? `(${owner})` : "", where && where !== "in-view" ? where : where ? "in-view" : ""].filter(Boolean).join(" ");
      const title = safe(section.title);
      if (section.kind === "heading") return `[${section.id}] h${section.level} "${title}" ${suffix}`.trimEnd();
      if (section.kind === "dialog") {
        const modal = element?.kind === "dialog" && element.modal ? " modal" : "";
        return `[${section.id}] dialog${modal} "${title}" ${suffix}`.trimEnd();
      }
      return `[${section.id}] landmark:${element?.role ?? "region"} ${section.title.startsWith("[") ? "" : `"${title}" `}${suffix}`.trimEnd();
    };
    const renderSection2 = (section, depth) => {
      const indent = "  ".repeat(depth);
      if (section.kind !== "page") {
        if (sectionBudget <= 0) {
          sectionsSkipped++;
          return;
        }
        sectionBudget--;
        lines.push(indent + sectionHeader(section));
      }
      const items = [];
      let omitted = 0;
      for (const id of section.elementIds) {
        const element = rawById.get(id);
        if (!element || !isPrintable(element) || view.byId[id]?.duplicateOf) continue;
        if (included.has(id)) items.push({ order: element.order, elementId: id });
        else omitted++;
      }
      for (const childId of section.childIds) {
        const child = sectionById.get(childId);
        if (child) items.push({ order: child.firstOrder, section: child });
      }
      items.sort((a, b) => a.order - b.order);
      const childIndent = section.kind === "page" ? indent : indent + "  ";
      for (const item of items) {
        if (item.section) renderSection2(item.section, section.kind === "page" ? depth : depth + 1);
        else if (item.elementId) lines.push(childIndent + describe(rawById.get(item.elementId)));
      }
      if (omitted > 0) lines.push(`${childIndent}\u2026 ${omitted} more element(s) not shown (budget)`);
    };
    const root = structure.sections[0];
    if (root) renderSection2(root, 0);
    if (sectionsSkipped > 0) lines.push(`\u2026 ${sectionsSkipped} more section(s) not shown (budget)`);
    const { page, viewport, coverage } = raw;
    const screens = viewport.height > 0 ? Math.round(viewport.documentHeight / viewport.height * 10) / 10 : 0;
    const header = [
      "BOETHEIA PAGE CONTEXT (format boetheia-context/1)",
      "Ids like e12 (elements) and s3 (sections) are the only valid references. Labels are quoted verbatim.",
      "Availability: in-view | below:N / above:N (screens to scroll) | hidden-until-revealed (clipped by a collapsed or off-screen container) | disabled",
      "",
      `PAGE "${safe(page.title)}"`,
      `URL ${redact(page.url)}`,
      `Language declared=${page.lang ?? "none"}${page.dominantScript ? `, dominant script=${page.dominantScript}` : ""}; state=${page.readyState}, ${page.visibilityState}${page.focusedElementId && validElementIds.has(page.focusedElementId) ? `; focus=${page.focusedElementId}` : ""}`,
      `Viewport ${viewport.width}x${viewport.height}, scrolled ${viewport.scrollY}/${viewport.documentHeight}px (page is ${screens} screens tall)`,
      `Captured ${raw.capturedAt}`
    ];
    const notes = [];
    for (const [kind, info] of Object.entries(coverage.byKind)) {
      if (info.truncated) notes.push(`${kind}: ${info.extracted}/${info.discovered} captured (${info.reason})`);
    }
    if (coverage.frames.found > 0) notes.push(`${coverage.frames.found} iframe(s) not inspected`);
    for (const diagnostic of raw.diagnostics) {
      if (diagnostic.code === "time-limit" || diagnostic.code === "element-errors") notes.push(diagnostic.message);
    }
    notes.push("Not captured: iframe contents, closed shadow roots, canvas/media, display:none content, plain page text");
    header.push(`Coverage notes: ${notes.join("; ")}`);
    const nav = structure.navigation;
    const crumbs = nav.breadcrumb?.linkIds.filter((id) => validElementIds.has(id)) ?? [];
    if (crumbs.length > 0) header.push(`Breadcrumb (declared by site): ${crumbs.join(" \u203A ")}`);
    header.push("", "OUTLINE");
    const tail = [];
    const observed = behavior.observed.slice(-options.maxObserved);
    if (observed.length > 0) {
      tail.push("", "OBSERVED (recorded while a person used the page)");
      for (const entry of observed) tail.push(describeObservation(entry, safe, validElementIds));
    }
    const text = [...header, ...lines, ...tail].join("\n");
    const nonAscii = (text.match(/[^\x00-\x7f]/g) ?? []).length;
    const estimatedTokens = Math.ceil((text.length - nonAscii) / 4 + nonAscii / 1.6);
    return {
      format: "boetheia-context/1",
      text,
      validElementIds: [...validElementIds],
      validSectionIds: [...validSectionIds],
      stats: {
        elementsIncluded: included.size,
        elementsOmitted: candidates.length - included.size,
        estimatedTokens
      }
    };
  }
  function describeObservation(entry, safe, validElementIds) {
    const ref = entry.trigger.ref;
    if (ref) validElementIds.add(ref.id);
    const who = ref ? `${ref.id} ${ref.role}${ref.name ? ` "${safe(ref.name)}"` : ""}` : "unknown element";
    const outcomes = entry.outcomes.map((outcome) => outcomeText(outcome, validElementIds)).join("; ");
    return `${entry.observationId} ${entry.trigger.eventType}${entry.trigger.isTrusted ? "" : " (scripted)"} on ${who} \u2192 ${outcomes}`;
  }
  function outcomeText(outcome, validElementIds) {
    switch (outcome.type) {
      case "url-changed":
        return "URL changed";
      case "attribute-changed":
        validElementIds.add(outcome.elementId);
        return `${outcome.elementId} ${outcome.attribute} ${outcome.from ?? "unset"}\u2192${outcome.to ?? "unset"}`;
      case "nodes-changed":
        return `${outcome.added} nodes added, ${outcome.removed} removed`;
      case "dialog-appeared":
        validElementIds.add(outcome.elementId);
        return `dialog ${outcome.elementId} appeared`;
      case "alert-appeared":
        validElementIds.add(outcome.elementId);
        return `${outcome.role} ${outcome.elementId} appeared (text not captured)`;
      case "page-unloading":
        return "page began unloading (destination unknown)";
      case "no-change-observed":
        return "no change observed";
    }
  }

  // src/messaging/protocol.ts
  var PROTOCOL_VERSION = 1;

  // src/messaging/client.ts
  var CONTENT_FILE = "dist/content.js";
  async function request(tabId2, type, ...payload) {
    const message = { boetheia: PROTOCOL_VERSION, type, ...payload[0] ?? {} };
    const response = await chrome.tabs.sendMessage(tabId2, message);
    if (!response) throw new Error("The page did not answer.");
    if (!response.ok) throw new Error(response.error);
    return response.data;
  }
  async function ensureContentScript(tabId2) {
    try {
      return await request(tabId2, "PING");
    } catch {
      await chrome.scripting.executeScript({ target: { tabId: tabId2 }, files: [CONTENT_FILE] });
      return await request(tabId2, "PING");
    }
  }

  // src/behavior/declared.ts
  var emptyTarget = () => ({
    url: null,
    opensNewContext: false,
    formId: null,
    controlsElementIds: [],
    inputKind: null
  });
  function declare(element, formsById) {
    const base = { id: `d_${element.id}`, elementId: element.id };
    const target = emptyTarget();
    switch (element.kind) {
      case "link": {
        target.url = element.href;
        target.opensNewContext = element.target === "_blank";
        const evidence = [{ elementId: element.id, field: "href", value: element.href }];
        switch (element.destination) {
          case "internal":
          case "external":
            return element.fileType ? { ...base, kind: "download", basis: `href ends in .${element.fileType}`, target, outcomeKnown: true, evidence } : { ...base, kind: "navigate", basis: "href", target, outcomeKnown: true, evidence };
          case "same-page":
            return { ...base, kind: "jump-to-anchor", basis: "href points into this page", target, outcomeKnown: true, evidence };
          case "mailto":
          case "tel":
            return { ...base, kind: "open-external-app", basis: `href uses ${element.destination}:`, target, outcomeKnown: true, evidence };
          case "script":
            return { ...base, kind: "script-action", basis: "href is javascript:", target, outcomeKnown: false, evidence };
          default:
            return { ...base, kind: "activate", basis: "link without a usable href", target, outcomeKnown: false, evidence };
        }
      }
      case "button": {
        const form = element.formId ? formsById.get(element.formId) : void 0;
        if (element.type === "submit" && form && form.kind === "form") {
          target.formId = form.id;
          target.url = form.action;
          return {
            ...base,
            kind: "submit-form",
            basis: "type=submit inside a form",
            target,
            outcomeKnown: true,
            evidence: [
              { elementId: element.id, field: "type", value: "submit" },
              { elementId: form.id, field: "action", value: form.action },
              { elementId: form.id, field: "method", value: form.method }
            ]
          };
        }
        target.controlsElementIds = element.relations.controls;
        if (element.states.hasPopup) {
          return {
            ...base,
            kind: "open-popup",
            basis: "aria-haspopup",
            target,
            outcomeKnown: true,
            evidence: [{ elementId: element.id, field: "aria-haspopup", value: element.states.hasPopup }]
          };
        }
        if (element.states.expanded !== null) {
          return {
            ...base,
            kind: "toggle-disclosure",
            basis: element.tag === "summary" ? "<details><summary>" : "aria-expanded",
            target,
            outcomeKnown: true,
            evidence: [{ elementId: element.id, field: "aria-expanded", value: String(element.states.expanded) }]
          };
        }
        if (element.states.pressed !== null) {
          return {
            ...base,
            kind: "toggle-state",
            basis: "aria-pressed",
            target,
            outcomeKnown: true,
            evidence: [{ elementId: element.id, field: "aria-pressed", value: String(element.states.pressed) }]
          };
        }
        return { ...base, kind: "activate", basis: "button with no declared effect", target, outcomeKnown: false, evidence: [] };
      }
      case "widget": {
        target.controlsElementIds = element.relations.controls;
        if (element.role === "tab") {
          return {
            ...base,
            kind: "select-tab",
            basis: "role=tab",
            target,
            outcomeKnown: element.relations.controlsDomIds.length > 0,
            evidence: [{ elementId: element.id, field: "aria-controls", value: element.relations.controlsDomIds.join(" ") || null }]
          };
        }
        return { ...base, kind: "activate", basis: `role=${element.role}`, target, outcomeKnown: false, evidence: [] };
      }
      case "form-control":
        target.inputKind = element.inputType ?? element.role;
        target.formId = element.formId;
        return {
          ...base,
          kind: "provide-input",
          basis: `role=${element.role}`,
          target,
          outcomeKnown: true,
          evidence: [{ elementId: element.id, field: "role", value: element.role }]
        };
      default:
        return null;
    }
  }
  function buildDeclaredBehavior(raw) {
    const formsById = /* @__PURE__ */ new Map();
    for (const element of raw.elements) if (element.kind === "form") formsById.set(element.id, element);
    const declared = [];
    for (const element of raw.elements) {
      const item = declare(element, formsById);
      if (item) declared.push(item);
    }
    return declared;
  }

  // src/schema/raw.ts
  var SCHEMA_VERSION = "3.0";

  // src/structure/navigation.ts
  var BREADCRUMB_NAME = /breadcrumb/i;
  var EARLY_ELEMENT_WINDOW = 12;
  var MAX_TARGETS = 300;
  function buildNavigation(raw, context) {
    const links = raw.elements.filter((element) => element.kind === "link");
    const navigationRegions = [];
    let breadcrumb = null;
    for (const element of raw.elements) {
      if (element.kind !== "landmark" || element.role !== "navigation") continue;
      const inside = links.filter((link) => context[link.id]?.landmarkId === element.id);
      navigationRegions.push({ landmarkId: element.id, name: element.name.text, linkIds: inside.map((l) => l.id) });
      if (!breadcrumb && BREADCRUMB_NAME.test(element.name.text)) {
        breadcrumb = {
          landmarkId: element.id,
          linkIds: inside.map((l) => l.id),
          currentLinkId: inside.find((l) => l.states.current !== null)?.id ?? null
        };
      }
    }
    const linkLists = [];
    const linksByContainer = /* @__PURE__ */ new Map();
    for (const link of links) {
      const containerId = context[link.id]?.containerId;
      if (!containerId) continue;
      const group = linksByContainer.get(containerId);
      if (group) group.push(link);
      else linksByContainer.set(containerId, [link]);
    }
    const elementById = new Map(raw.elements.map((e) => [e.id, e]));
    for (const [containerId, inside] of linksByContainer) {
      const container = elementById.get(containerId);
      if (!container || container.kind !== "container" || container.role !== "list") continue;
      const itemCount = container.itemCount ?? 0;
      if (inside.length >= 3 && itemCount > 0 && inside.length / itemCount >= 0.6) {
        linkLists.push({ containerId, linkIds: inside.map((l) => l.id), itemCount });
      }
    }
    const earlyAnchorLinkIds = links.filter((link) => link.destination === "same-page" && link.order < EARLY_ELEMENT_WINDOW).map((link) => link.id);
    const targets = /* @__PURE__ */ new Map();
    for (const link of links) {
      if (!link.href) continue;
      const existing = targets.get(link.href);
      if (existing) {
        existing.linkIds.push(link.id);
        if (link.name.text && !existing.labels.includes(link.name.text) && existing.labels.length < 3) {
          existing.labels.push(link.name.text);
        }
      } else if (targets.size < MAX_TARGETS) {
        targets.set(link.href, {
          href: link.href,
          destination: link.destination,
          fileType: link.fileType,
          linkIds: [link.id],
          labels: link.name.text ? [link.name.text] : []
        });
      }
    }
    return {
      currentUrl: raw.page.url,
      navigationRegions,
      linkLists,
      breadcrumb,
      earlyAnchorLinkIds,
      targets: [...targets.values()],
      relLinks: raw.page.relLinks
    };
  }

  // src/structure/build-structure.ts
  function buildStructure(raw) {
    const byId = /* @__PURE__ */ new Map();
    for (const element of raw.elements) byId.set(element.id, element);
    const children = {};
    const roots = [];
    for (const element of raw.elements) {
      if (element.parentId && byId.has(element.parentId)) {
        (children[element.parentId] ??= []).push(element.id);
      } else {
        roots.push(element.id);
      }
    }
    const context = {};
    for (const element of raw.elements) {
      const parent = element.parentId ? byId.get(element.parentId) : void 0;
      const inherited = parent ? context[parent.id] : void 0;
      context[element.id] = {
        sectionId: null,
        sectionPath: [],
        landmarkId: parent?.kind === "landmark" ? parent.id : inherited?.landmarkId ?? null,
        dialogId: parent?.kind === "dialog" ? parent.id : inherited?.dialogId ?? null,
        formId: parent?.kind === "form" ? parent.id : inherited?.formId ?? null,
        containerId: parent?.kind === "container" ? parent.id : inherited?.containerId ?? null
      };
    }
    const sections = [];
    const sectionById = /* @__PURE__ */ new Map();
    const newSection = (init) => {
      const section = { ...init, id: `s${sections.length}`, childIds: [], elementIds: [] };
      sections.push(section);
      sectionById.set(section.id, section);
      if (section.parentId) sectionById.get(section.parentId)?.childIds.push(section.id);
      return section;
    };
    const root = newSection({
      kind: "page",
      title: raw.page.title || "(untitled page)",
      level: null,
      headingId: null,
      scopeElementId: null,
      parentId: null,
      firstOrder: 0
    });
    const scopes = /* @__PURE__ */ new Map([["", { scopeSectionId: root.id, stack: [] }]]);
    const scopeKeyOf = (id) => context[id]?.dialogId ?? context[id]?.landmarkId ?? "";
    const currentSectionOf = (state) => state.stack.at(-1)?.sectionId ?? state.scopeSectionId;
    const pathOf = (sectionId) => {
      const path = [];
      let cursor = sectionById.get(sectionId);
      while (cursor && cursor.kind !== "page") {
        path.unshift(cursor.title);
        cursor = cursor.parentId ? sectionById.get(cursor.parentId) : void 0;
      }
      return path;
    };
    for (const element of raw.elements) {
      const state = scopes.get(scopeKeyOf(element.id)) ?? scopes.get("");
      const ctx = context[element.id];
      if (element.kind === "landmark" || element.kind === "dialog") {
        const scope = newSection({
          kind: element.kind,
          title: element.name.text || `[${element.role}]`,
          level: null,
          headingId: null,
          scopeElementId: element.id,
          // A landmark or dialog is a region of its own, not a subsection of
          // whichever heading happened to precede it, so it hangs off its scope.
          parentId: state.scopeSectionId,
          firstOrder: element.order
        });
        scopes.set(element.id, { scopeSectionId: scope.id, stack: [] });
        ctx.sectionId = scope.id;
      } else if (element.kind === "heading") {
        while (state.stack.length > 0 && (state.stack.at(-1)?.level ?? 0) >= element.level) state.stack.pop();
        const section = newSection({
          kind: "heading",
          title: element.name.text,
          level: element.level,
          headingId: element.id,
          scopeElementId: null,
          parentId: currentSectionOf(state),
          firstOrder: element.order
        });
        state.stack.push({ level: element.level, sectionId: section.id });
        ctx.sectionId = section.id;
      } else {
        const sectionId = currentSectionOf(state);
        sectionById.get(sectionId)?.elementIds.push(element.id);
        ctx.sectionId = sectionId;
      }
      ctx.sectionPath = pathOf(ctx.sectionId);
    }
    return {
      schemaVersion: "3.0",
      layer: "structure",
      derivedFrom: {
        documentId: raw.session.documentId,
        sequence: raw.session.sequence,
        capturedAt: raw.capturedAt
      },
      containment: { roots, children },
      sections,
      elementContext: context,
      navigation: buildNavigation(raw, context)
    };
  }

  // src/pipeline.ts
  function buildDocument(raw, observed = []) {
    const structure = buildStructure(raw);
    const behavior = {
      schemaVersion: "3.0",
      layer: "behavior",
      derivedFrom: structure.derivedFrom,
      declared: buildDeclaredBehavior(raw),
      observed
    };
    return { schemaVersion: SCHEMA_VERSION, raw, structure, behavior, enrichment: null };
  }
  function withObservations(doc2, observed) {
    return { ...doc2, behavior: { ...doc2.behavior, observed } };
  }

  // src/storage/snapshot-store.ts
  var docKey = (tabId2) => `boetheia:doc:${tabId2}`;
  var SETTINGS_KEY = "boetheia:settings";
  function isDocument(value) {
    if (typeof value !== "object" || value === null) return false;
    const candidate = value;
    return candidate.schemaVersion === SCHEMA_VERSION && candidate.raw?.layer === "raw" && candidate.structure?.layer === "structure";
  }
  async function saveDocument(tabId2, doc2) {
    await chrome.storage.session.set({ [docKey(tabId2)]: doc2 });
  }
  async function loadDocument(tabId2) {
    const stored = await chrome.storage.session.get(docKey(tabId2));
    const value = stored[docKey(tabId2)];
    return isDocument(value) ? value : null;
  }
  var DEFAULT_SETTINGS = {
    capture: {},
    redaction: DEFAULT_REDACTION,
    maxContextElements: 250
  };
  async function loadSettings() {
    const stored = await chrome.storage.local.get(SETTINGS_KEY);
    const value = stored[SETTINGS_KEY];
    return {
      capture: { ...DEFAULT_SETTINGS.capture, ...value?.capture ?? {} },
      redaction: { ...DEFAULT_REDACTION, ...value?.redaction ?? {} },
      maxContextElements: value?.maxContextElements ?? DEFAULT_SETTINGS.maxContextElements
    };
  }

  // src/popup/popup.ts
  var $ = (id) => document.getElementById(id);
  var statusEl = $("status");
  var resultEl = $("result");
  var captureBtn = $("capture");
  var recordBtn = $("record");
  var copyContextBtn = $("copy-context");
  var copyJsonBtn = $("copy-json");
  var tabId = null;
  var doc = null;
  var recording = false;
  function h(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== void 0) node.textContent = text;
    return node;
  }
  function row(primary, meta, secondary) {
    const li = h("li");
    li.append(h("span", primary ? "name" : "name unnamed", primary || "(no accessible name)"));
    const metaText = meta.filter(Boolean).join(" \xB7 ");
    if (metaText) li.append(h("span", "meta", metaText));
    if (secondary) li.append(h("span", "secondary", secondary));
    return li;
  }
  var refOf = (raw, documentId) => ({
    documentId,
    id: raw.id,
    selector: raw.locator.selector,
    fingerprint: raw.locator.fingerprint,
    role: raw.role,
    name: raw.name.text
  });
  function elementRow(element, current) {
    const flags = [element.role];
    if (element.geometry.visibility === "clipped") flags.push("hidden until revealed");
    else if (element.geometry.inViewport) flags.push("in view");
    if (element.states.disabled) flags.push("disabled");
    if (element.states.expanded !== null) flags.push(element.states.expanded ? "expanded" : "collapsed");
    let secondary;
    if (element.kind === "link") secondary = element.href ?? `(${element.destination})`;
    if (element.kind === "form") secondary = `${element.method.toUpperCase()} ${element.action ?? ""}`;
    if (element.kind === "container" && element.table) {
      secondary = `${element.table.rowCount} rows \xB7 columns: ${element.table.columnHeaders.join(" | ")}`;
    }
    if (element.kind === "form-control" && element.nameMayReflectValue) flags.push("name withheld");
    const li = row(element.kind === "form-control" && element.nameMayReflectValue ? "" : element.name.text, [element.id, ...flags], secondary);
    li.classList.add("pick");
    li.title = "Click to highlight on the page";
    li.addEventListener("click", () => {
      if (tabId === null) return;
      void request(tabId, "HIGHLIGHT", { ref: refOf(element, current.raw.session.documentId) }).then((result) => {
        statusEl.textContent = result.found ? `Highlighted ${element.id} (found by ${result.method})` : result.ambiguous ? "Several elements match; could not pick one." : "Could not find that element any more.";
      });
    });
    return li;
  }
  function renderSection(section, current) {
    const byId = new Map(current.raw.elements.map((e) => [e.id, e]));
    const details = h("details");
    const printable = section.elementIds.map((id) => byId.get(id)).filter((e) => !!e && e.kind !== "heading" && e.kind !== "landmark" && e.kind !== "dialog");
    const label = section.kind === "heading" ? `h${section.level} ${section.title}` : section.kind === "page" ? section.title : `${section.kind}: ${section.title}`;
    details.open = section.kind === "page" || printable.length > 0 && printable.length <= 8;
    details.append(h("summary", void 0, `${label} (${printable.length})`));
    const items = [];
    for (const element of printable) items.push({ order: element.order, node: elementRow(element, current) });
    for (const childId of section.childIds) {
      const child = current.structure.sections.find((s) => s.id === childId);
      if (child) items.push({ order: child.firstOrder, node: renderSection(child, current) });
    }
    items.sort((a, b) => a.order - b.order);
    const list = h("ul");
    for (const item of items) {
      if (item.node.tagName === "LI") list.append(item.node);
      else {
        const li = h("li");
        li.append(item.node);
        list.append(li);
      }
    }
    if (items.length === 0) details.append(h("p", "empty", "Nothing captured directly in this section"));
    else details.append(list);
    return details;
  }
  function render(current) {
    resultEl.replaceChildren();
    const { raw, structure, behavior } = current;
    const page = h("div");
    page.append(
      h("strong", void 0, raw.page.title || "(untitled page)"),
      h("span", "secondary", raw.page.url),
      h(
        "span",
        "secondary",
        `Declared language ${raw.page.lang ?? "none"}${raw.page.dominantScript ? ` \xB7 text is mostly ${raw.page.dominantScript}` : ""} \xB7 viewport ${raw.viewport.width}\xD7${raw.viewport.height}, scrolled ${raw.viewport.scrollY}/${raw.viewport.documentHeight}px \xB7 ${raw.page.readyState}`
      )
    );
    resultEl.append(page);
    const limited = Object.entries(raw.coverage.byKind).filter(([, info]) => info.truncated);
    if (limited.length > 0 || raw.diagnostics.length > 0) {
      const warnings = h("details");
      warnings.append(h("summary", "warn", `Coverage notes (${limited.length + raw.diagnostics.length})`));
      const list = h("ul");
      for (const [kind, info] of limited) list.append(row(`${kind}: ${info.extracted}/${info.discovered}`, [info.reason]));
      for (const d of raw.diagnostics) list.append(row(d.message, [d.code, String(d.count)]));
      list.append(row("Never captured", [raw.coverage.limitations.join(", ")]));
      warnings.append(list);
      resultEl.append(warnings);
    }
    const root = structure.sections[0];
    if (root) resultEl.append(renderSection(root, current));
    const nav = structure.navigation;
    const navDetails = h("details");
    navDetails.append(h("summary", void 0, `Navigation (${nav.targets.length} destinations)`));
    const navList = h("ul");
    navList.append(
      row(`${nav.navigationRegions.length} navigation landmark(s), ${nav.linkLists.length} link list(s)`, [
        nav.breadcrumb ? "breadcrumb declared" : "no declared breadcrumb"
      ])
    );
    for (const target of nav.targets.slice(0, 40)) {
      navList.append(row(target.labels[0] ?? "", [target.destination, `${target.linkIds.length}\xD7`], target.href));
    }
    navDetails.append(navList);
    resultEl.append(navDetails);
    const behaviorDetails = h("details");
    behaviorDetails.append(
      h("summary", void 0, `Behavior (${behavior.declared.length} declared, ${behavior.observed.length} observed)`)
    );
    const behaviorList = h("ul");
    for (const entry of behavior.observed) {
      behaviorList.append(
        row(`${entry.trigger.eventType} ${entry.trigger.ref?.name ?? entry.trigger.ref?.role ?? ""}`, [entry.observationId], entry.outcomes.map((o) => o.type).join(", "))
      );
    }
    if (behavior.observed.length === 0) behaviorList.append(row("Nothing recorded yet", ['press "Start recording" and use the page']));
    behaviorDetails.append(behaviorList);
    resultEl.append(behaviorDetails);
    const rawDetails = h("details");
    rawDetails.append(h("summary", void 0, "Raw layer JSON"), h("pre", void 0, JSON.stringify(raw, null, 2)));
    resultEl.append(rawDetails);
    copyContextBtn.disabled = false;
    copyJsonBtn.disabled = false;
    statusEl.textContent = `${raw.elements.length} elements \xB7 ${structure.sections.length} sections \xB7 captured ${new Date(raw.capturedAt).toLocaleTimeString()}`;
  }
  async function activeTabId() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === void 0) throw new Error("No active tab found.");
    return tab.id;
  }
  async function capture() {
    statusEl.textContent = "Capturing\u2026";
    captureBtn.disabled = true;
    try {
      tabId = await activeTabId();
      const ping = await ensureContentScript(tabId);
      setRecording(ping.recording);
      const settings = await loadSettings();
      const raw = await request(tabId, "CAPTURE", { options: settings.capture });
      const observed = await request(tabId, "RECORDING_READ");
      doc = buildDocument(raw, observed);
      await saveDocument(tabId, doc);
      render(doc);
    } catch (error) {
      resultEl.replaceChildren();
      copyContextBtn.disabled = true;
      copyJsonBtn.disabled = true;
      statusEl.textContent = `Can't inspect this tab: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      captureBtn.disabled = false;
    }
  }
  function setRecording(value) {
    recording = value;
    recordBtn.textContent = recording ? "Stop recording" : "Start recording";
    recordBtn.classList.toggle("on", recording);
  }
  async function toggleRecording() {
    if (tabId === null) return;
    try {
      if (recording) {
        await request(tabId, "RECORDING_STOP");
        setRecording(false);
        const observed = await request(tabId, "RECORDING_READ");
        if (doc) {
          doc = withObservations(doc, observed);
          await saveDocument(tabId, doc);
          render(doc);
        }
      } else {
        await request(tabId, "RECORDING_START");
        setRecording(true);
        statusEl.textContent = "Recording: use the page, then reopen this popup and press Stop.";
      }
    } catch (error) {
      statusEl.textContent = error instanceof Error ? error.message : String(error);
    }
  }
  async function copy(text, message) {
    await navigator.clipboard.writeText(text);
    statusEl.textContent = message;
  }
  captureBtn.addEventListener("click", () => void capture());
  recordBtn.addEventListener("click", () => void toggleRecording());
  copyJsonBtn.addEventListener("click", () => {
    if (doc) void copy(JSON.stringify(doc, null, 2), "Layered JSON copied.");
  });
  copyContextBtn.addEventListener("click", () => {
    if (!doc) return;
    void loadSettings().then((settings) => {
      const context = buildLLMContext(doc, {
        redaction: settings.redaction,
        maxElements: settings.maxContextElements
      });
      return copy(context.text, `AI context copied (~${context.stats.estimatedTokens} tokens, ${context.stats.elementsOmitted} elements omitted).`);
    });
  });
  void (async () => {
    try {
      tabId = await activeTabId();
      const cached = await loadDocument(tabId);
      if (cached) {
        doc = cached;
        render(cached);
        statusEl.textContent = "Showing last capture, refreshing\u2026";
      }
    } catch {
    }
    await capture();
  })();
})();
//# sourceMappingURL=popup.js.map
=======
import { inspectPage } from './page-inspector.js';
const statusEl = document.getElementById('status');
const resultEl = document.getElementById('result');
const inspectBtn = document.getElementById('inspect');
const copyBtn = document.getElementById('copy');
let lastSnapshot = null;
/**
 * Run the inspector inside the active tab.
 *
 * Only the `activeTab` + `scripting` permissions are needed: the user clicking
 * the toolbar icon grants temporary access to this one tab, so the extension
 * has no standing access to every website.
 */
async function inspectActiveTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined)
        throw new Error('No active tab found.');
    const [injection] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: inspectPage,
    });
    if (!injection?.result)
        throw new Error('The page returned no data.');
    return injection.result;
}
// ---- rendering --------------------------------------------------------------
// Page content is untrusted, so everything is rendered with textContent (never innerHTML).
function h(tag, className, text) {
    const node = document.createElement(tag);
    if (className)
        node.className = className;
    if (text !== undefined)
        node.textContent = text;
    return node;
}
function section(title, count, truncated, rows) {
    const details = h('details');
    details.open = count > 0 && count <= 15;
    details.append(h('summary', undefined, `${title} (${count}${truncated ? '+' : ''})`));
    if (rows.length === 0)
        details.append(h('p', 'empty', 'None found'));
    else {
        const list = h('ul');
        for (const row of rows)
            list.append(row);
        details.append(list);
    }
    return details;
}
function row(primary, meta, secondary) {
    const li = h('li');
    li.append(h('span', primary ? 'name' : 'name unnamed', primary || '(no accessible name)'));
    const metaText = meta.filter(Boolean).join(' · ');
    if (metaText)
        li.append(h('span', 'meta', metaText));
    if (secondary)
        li.append(h('span', 'secondary', secondary));
    return li;
}
function render(s) {
    resultEl.replaceChildren();
    const t = s.truncated;
    const page = h('div', 'page');
    page.append(h('strong', undefined, s.page.title || '(untitled page)'), h('div', 'secondary', s.page.url));
    resultEl.append(page);
    resultEl.append(section('Headings', s.headings.length, !!t.headings, s.headings.map((x) => row(x.name, [`h${x.level}`]))), section('Landmarks', s.landmarks.length, !!t.landmarks, s.landmarks.map((x) => row(x.name, [x.role]))), section('Links', s.links.length, !!t.links, s.links.map((x) => row(x.name, [
        'link', x.landmark ?? '', x.external ? 'external' : '', x.inViewport ? 'in view' : '',
    ], x.href ?? undefined))), section('Buttons', s.buttons.length, !!t.buttons, s.buttons.map((x) => row(x.name, [
        'button', x.disabled ? 'disabled' : '', x.expanded === null ? '' : `expanded=${x.expanded}`,
        x.landmark ?? '',
    ]))), section('Form controls (values never read)', s.formControls.length, !!t.formControls, s.formControls.map((x) => row(x.name, [
        x.role, x.inputType ?? '', x.required ? 'required' : '', x.disabled ? 'disabled' : '',
        `name from ${x.nameSource}`,
    ]))));
    const raw = h('details');
    raw.append(h('summary', undefined, 'Raw JSON'), h('pre', undefined, JSON.stringify(s, null, 2)));
    resultEl.append(raw);
}
// ---- wiring -----------------------------------------------------------------
async function run() {
    statusEl.textContent = 'Inspecting…';
    inspectBtn.disabled = true;
    try {
        lastSnapshot = await inspectActiveTab();
        render(lastSnapshot);
        copyBtn.disabled = false;
        const n = lastSnapshot;
        statusEl.textContent =
            `${n.headings.length} headings · ${n.links.length} links · ` +
                `${n.buttons.length} buttons · ${n.formControls.length} form controls`;
    }
    catch (err) {
        lastSnapshot = null;
        copyBtn.disabled = true;
        resultEl.replaceChildren();
        // Browser-internal pages (chrome://, the Web Store, PDF viewer, ...) cannot be inspected.
        statusEl.textContent = `Can't inspect this tab: ${err instanceof Error ? err.message : String(err)}`;
    }
    finally {
        inspectBtn.disabled = false;
    }
}
inspectBtn.addEventListener('click', run);
copyBtn.addEventListener('click', async () => {
    if (!lastSnapshot)
        return;
    await navigator.clipboard.writeText(JSON.stringify(lastSnapshot, null, 2));
    statusEl.textContent = 'Snapshot JSON copied to clipboard.';
});
void run(); // inspect immediately when the popup opens
>>>>>>> 6f780a8 (Removed boetheia-page-inspector)
