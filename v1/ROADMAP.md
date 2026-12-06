# ExtensionBuilder.md

**A from-scratch guide to building the Boētheia Page Inspector web extension**

This guide walks through building a Manifest V3 browser extension that inspects the page you are viewing and reports its title, URL, headings, landmarks, links, buttons, form controls (never their values), and accessible names and roles. It begins with the very first folder and ends with packaging.

Every step uses the same four parts:

| Part | Meaning |
|---|---|
| **What** | The thing you are doing |
| **Why** | The reason it exists and what breaks without it |
| **How** | Exact actions, in order |
| **Check** | How you know the step worked before moving on |

There are no code listings. Each file is described by what it must contain and why, so you can write it yourself or ask for help on one file at a time.

---

## Table of contents

- [Part A: Understand before you build](#part-a-understand-before-you-build)
- [Part B: Set up the workspace](#part-b-set-up-the-workspace)
- [Part C: Design the extension](#part-c-design-the-extension)
- [Part D: Build the extension](#part-d-build-the-extension)
- [Part E: Run, debug, test](#part-e-run-debug-test)
- [Part F: Review, package, grow](#part-f-review-package-grow)
- [Troubleshooting table](#troubleshooting-table)
- [Glossary](#glossary)
- [References](#references)

---

## Part A: Understand before you build

### Step 0. Learn the vocabulary and the moving parts

**What.** A web extension is a small program, made of ordinary web files (HTML, CSS, JavaScript, JSON), that the browser loads with extra powers. It can read pages, add toolbar buttons, and talk to browser features.

**Why.** Most extension mistakes come from not knowing *where* code runs. An extension has several separate "worlds", and each can do different things.

**How.** Learn these five places code can run:

| Place | What it is | Can it touch the web page DOM? | Can it use `chrome.*` APIs? |
|---|---|---|---|
| **Manifest** (`manifest.json`) | A declaration file, not code. Tells the browser what the extension is and what it may do | n/a | n/a |
| **Popup** | A tiny HTML page that opens when you click the toolbar icon. Closes when it loses focus | No | Yes (most) |
| **Background service worker** | Event-driven script with no page. Starts when needed, stops when idle (Manifest V3) | No | Yes (all you have permission for) |
| **Content script** | JavaScript the browser runs *inside* a web page, in an "isolated world" | Yes (shares the DOM, not the page's JavaScript variables) | Only a few |
| **Injected function** | A function sent into a page at runtime with `chrome.scripting.executeScript` | Yes | No |

This sample uses **popup + injected function** only. That is the smallest design that can read a page. Later phases of Boētheia add a background worker and content scripts (see [Step 19](#step-19-grow-toward-the-boētheia-architecture)).

Also learn these three ideas:

1. **Manifest V3 (MV3).** The current extension format. It replaced Manifest V2. Always follow MV3 documentation.
2. **Permissions.** The extension must declare what it needs. Fewer permissions means more user trust and an easier store review.
3. **Serialization.** When you inject a function with `executeScript`, the browser converts it to text, sends it to the page, and runs it there. It cannot see variables from the file it was written in.

**Check.** You can answer without looking: *Which part can read the page's headings? Which part draws the popup UI? Why can an injected function not call another function from `popup.ts`?*

---

### Step 1. Decide what the extension will and will not do

**What.** Write a one-paragraph scope and a "never" list.

**Why.** A page inspector touches whatever the user is looking at, including banking pages and forms. Decisions made now (what to skip) are much cheaper than fixing leaks later. This also matches your README's data-minimization principle.

**How.** Write these decisions in a `docs/scope.md` (created in Step 4) or just in your notes:

*Will collect:*
- Page title and URL (without query string and fragment)
- Headings (h1 to h6 and `role="heading"`), with levels
- Landmarks and named sections (navigation, main, banner, footer, named regions and forms)
- Links and buttons, each with accessible name, role and state
- Form controls with role, type, accessible name, required/disabled/read-only, placeholder, autocomplete hint

*Will never collect:*
- Anything a user typed, selected or ticked (no `value`, no `checked`, no selected option, no textarea text)
- Contents of `<input type="hidden">`
- Query strings, credentials in URLs, `javascript:` or `data:` payloads
- Anything from other tabs or without the user clicking the icon

*Known limits (accepted for now):*
- Only the top frame, not `<iframe>` contents
- Only open shadow roots
- Simplified accessible-name computation
- Item caps to keep output small

**Check.** Every item in the user's request (title, URL, headings, section labels, links, buttons, form controls without values, names and roles) appears in the "will collect" list.

---

## Part B: Set up the workspace

### Step 2. Install the tools

**What.** Install Node.js (LTS), Git, a Chromium-based browser (Chrome, Edge, Brave) and a code editor (VS Code recommended).

**Why.**
- **Node.js + npm** run the TypeScript compiler and tests.
- **Git** gives you history and a safety net.
- **Chrome** is where you load and debug the extension.
- **VS Code** has built-in TypeScript support.

**How.**
1. Download Node.js LTS from nodejs.org and install it.
2. Download Git from git-scm.com and install it.
3. Install Chrome, and VS Code if you do not have them.
4. Open a terminal (Terminal on macOS/Linux, PowerShell on Windows).
5. Run the three version commands below.

```bash
node --version
npm --version
git --version
```

**Check.** All three print a version number. Node should be 18 or higher.

---

### Step 3. Create the first folder (the project root)

**What.** Create one folder that will hold the whole extension and move into it.

**Why.** Everything (source, build output, tests, docs) lives under one root. Chrome's "Load unpacked" button points at this folder, so it must contain `manifest.json` directly at its top level.

**How.**
1. Pick a parent location you will remember, for example a `projects` folder in your home directory. Create it if missing.
2. Create the project folder named `boetheia-page-inspector` (lowercase, hyphens, no spaces, because spaces break many command-line tools).
3. Move into it.

macOS / Linux:

```bash
mkdir -p ~/projects
cd ~/projects
mkdir boetheia-page-inspector
cd boetheia-page-inspector
```

Windows PowerShell:

```powershell
mkdir $HOME\projects
cd $HOME\projects
mkdir boetheia-page-inspector
cd boetheia-page-inspector
```

4. Open it in VS Code: `code .` (or File > Open Folder).

**Check.** `pwd` (or `cd` on Windows) shows a path ending in `boetheia-page-inspector`, and the folder is empty.

---

### Step 4. Create the subfolders

**What.** Make the four folders the project will use.

**Why.** Separating source from build output prevents mistakes:

| Folder | Holds | Edited by hand? |
|---|---|---|
| `src/` | TypeScript source files | Yes |
| `dist/` | Compiled JavaScript the browser actually runs | No (generated; overwritten on every build) |
| `test/` | A sample web page and an automated test | Yes |
| `docs/` | Notes such as your scope list and this guide | Yes |

The extension cannot run TypeScript directly, so the browser loads `dist/`, not `src/`.

**How.**

```bash
mkdir src dist test docs
```

(PowerShell: `mkdir src, dist, test, docs`.)

**Check.** `ls` shows `dist  docs  src  test`.

---

### Step 5. Start version control

**What.** Turn the folder into a Git repository and tell Git what to ignore.

**Why.** You can undo mistakes and compare changes. Ignoring `node_modules/` keeps thousands of downloaded files out of history.

**How.**
1. Run `git init`.
2. Create a file named `.gitignore` (note the leading dot) containing these lines, one per line:
   - `node_modules/`
   - `*.zip`
   - `.DS_Store`
3. Decision: whether to commit `dist/`. For a learning project, **commit it** so the extension loads immediately after cloning. For a team project, ignore it and build in CI. Pick one and write it in `docs/scope.md`.
4. Make the first commit: `git add .` then `git commit -m "Initial project structure"`.

**Check.** `git status` prints "nothing to commit, working tree clean".

---

### Step 6. Create `package.json`

**What.** Generate the file that describes your Node project and holds its scripts.

**Why.** It records dependencies (so anyone can reinstall them with one command) and defines shortcuts such as `npm run build`.

**How.**
1. Run `npm init -y`. This creates `package.json` with defaults.
2. Open it and edit these fields:

| Field | Value | Reason |
|---|---|---|
| `name` | `boetheia-page-inspector` | Lowercase, matches the folder |
| `version` | `0.1.0` | Pre-release |
| `private` | `true` | Prevents accidentally publishing to npm |
| `type` | `module` | Makes `.js` files ES modules, matching the popup's `<script type="module">` |
| `scripts.build` | `tsc` | Compile once |
| `scripts.watch` | `tsc --watch` | Recompile on every save |
| `scripts.clean` | `rm -rf dist` | Delete build output (on Windows use `rimraf dist` after installing it) |

3. Remove the default `main` and the placeholder `test` script if present (an extension has no `main` entry).

**Check.** `npm run build` now fails with "tsc not found". That is expected, because TypeScript is not installed yet.

---

### Step 7. Install dependencies

**What.** Install TypeScript and the Chrome API type definitions as development dependencies.

**Why.**
- **TypeScript** catches mistakes (a wrong property name, a possibly-missing value) before you run the code. Your README names it as the main language.
- **@types/chrome** teaches TypeScript what `chrome.tabs` and `chrome.scripting` look like, giving autocomplete and error checking.
- **Playwright** (optional) drives a real browser for automated tests (Step 17).

**How.**

```bash
npm install --save-dev typescript @types/chrome
npm install --save-dev playwright
npx playwright install chromium
```

The last command downloads the browser Playwright controls. Skip the two Playwright lines if you only want manual testing for now.

**Check.** `npx tsc --version` prints a version and `node_modules/` exists. `package.json` now lists a `devDependencies` section.

---

### Step 8. Create `tsconfig.json`

**What.** Configure the TypeScript compiler.

**Why.** Without it, `tsc` guesses. The settings below decide what JavaScript is produced and how strictly your code is checked. An extension needs modern JavaScript output because browsers that support MV3 are modern, and it needs the browser (DOM) type library because the code touches `document`.

**How.** Create `tsconfig.json` in the project root with these settings:

| Setting | Value | Reason |
|---|---|---|
| `target` | `ES2022` | Modern output. Avoids compiler helper functions that would break the injected function (Step 12) |
| `module` | `ES2022` | Keep `import`/`export`, which the popup's module script understands |
| `moduleResolution` | `Bundler` | Lets you write `./file.js` in imports for `.ts` files |
| `lib` | `ES2022`, `DOM`, `DOM.Iterable` | Language features plus browser types |
| `types` | `chrome` | Loads the extension API types |
| `strict` | `true` | Turns on the safest checking level |
| `rootDir` | `src` | Source lives here |
| `outDir` | `dist` | Compiled output goes here, mirroring `src` |
| `skipLibCheck` | `true` | Skips checking third-party type files, faster and avoids unrelated errors |
| `include` | `["src"]` | Only compile the `src` folder |

**Check.** `npx tsc` prints no errors (it may report "no input files", which is fine until Step 10).

---

## Part C: Design the extension

### Step 9. Plan the data contract (`src/types.ts`)

**What.** Define, in TypeScript types, the exact JSON the inspector will return.

**Why.** Writing the output shape first makes every later file simpler: the inspector must produce it, the popup must display it, tests assert against it, and later the context engine and AI layer will consume it. It also lets you enforce privacy *in the type system*: if there is no field called `value`, no code can accidentally return one.

**How.** Create `src/types.ts` with only type definitions (no logic). Include:

1. **`NameSource`**: a fixed list of strings describing where an accessible name came from: `aria-labelledby`, `aria-label`, `label`, `alt`, `value` (the HTML attribute written by the site, e.g. on a Submit button), `content`, `title`, `placeholder`, `none`. Why: when a name looks wrong you can see which rule produced it, and an element matcher later can weight sources differently.
2. **`HeadingInfo`**: `level` (1 to 6) and `name`.
3. **`LandmarkInfo`**: `role` and `name`.
4. **`LinkInfo`**: `role` (always `link`), `name`, `nameSource`, `href` (sanitized, or null), `external` (true if different origin), `landmark` (role of nearest enclosing landmark, or null), `inViewport`.
5. **`ButtonInfo`**: `role`, `name`, `nameSource`, `tag`, `type`, `disabled`, `expanded` (true/false/null from `aria-expanded`), `landmark`, `inViewport`.
6. **`FormControlInfo`**: `role`, `tag`, `inputType`, `name`, `nameSource`, `required`, `disabled`, `readOnly`, `placeholder`, `autocomplete`, `landmark`, `inViewport`. **No value field. No checked field. No options field.**
7. **`PageSnapshot`**: `capturedAt` (ISO timestamp), `page` (`title`, `url`, `lang`), the five lists above, and `truncated` (a record saying which lists hit the item cap).

Why `landmark` on every element: "Contact" in the footer and "Contact" in the main menu are different targets. Surrounding region is cheap context that makes matching reliable.

**Check.** `npx tsc` compiles with no errors and creates `dist/types.js` (nearly empty, since types are erased).

---

### Step 10. Decide the inspection rules before coding them

**What.** Write down, in plain language, how the inspector decides what to include. Put it in `docs/inspection-rules.md`.

**Why.** The rules are the product. Pages are messy; if you improvise during coding you will produce inconsistent results.

**How.** Decide and record each rule:

**A. What counts as visible.** Include an element only if all are true:
- It has no ancestor with the `hidden` attribute or `aria-hidden="true"`
- Its bounding box is not 0 by 0
- Its computed `visibility` is not `hidden`
- (`display: none` already gives a 0 by 0 box)
- Known gap: `opacity: 0` and off-screen positioning are not detected

**B. Role.** Use the explicit `role` attribute if present (first token). Otherwise the implicit role from the tag:

| Element | Role |
|---|---|
| `a[href]`, `area[href]` | link |
| `button` | button |
| `h1` to `h6` | heading |
| `input` | by `type`: button/submit/reset/image give button; checkbox; radio; range gives slider; number gives spinbutton; search gives searchbox; text/email/tel/url/password give textbox; with a `list` attribute gives combobox; other types (date, file, color) give none |
| `select` | combobox (listbox if `multiple` or size above 1) |
| `textarea` | textbox |
| `nav` | navigation |
| `main` | main |
| `aside` | complementary |
| `header` | banner, only if not inside article/aside/main/nav/section |
| `footer` | contentinfo, same rule |
| `section` | region, **only if it has an accessible name** |
| `form` | form, **only if it has an accessible name** |
| `search` | search |

**C. Accessible name order** (first non-empty wins):
1. `aria-labelledby` (text of the referenced elements)
2. `aria-label`
3. Native label: `<label for>` or a wrapping `<label>`, via the element's `labels` property
4. `alt` for images and `input type=image`
5. The `value` *attribute* for button-type inputs (site-written text such as "Save draft")
6. Content: the element's visible text, including `alt` of child images, skipping hidden children
7. `title` attribute
8. `placeholder` (inputs and textareas only, last resort)

Two special rules:
- Landmarks and form controls are **not** named from their content (a `<nav>` is not named by every link inside it).
- When reading a `<label>`'s text, skip any `<input>`, `<textarea>` and `<select>` inside it. This is what prevents typed text from leaking through a wrapping label.

**D. Safe URLs.**
- Page URL: remove query string, fragment and credentials.
- Link URLs: remove query string and credentials, keep the fragment (in-page anchors are useful and rarely secret).
- `javascript:`, `data:`, `blob:`: store only the scheme.
- `mailto:`, `tel:`: keep the address, drop any `?subject=...`.

**E. Limits.** At most 200 items per list; names cut to 120 characters with an ellipsis; mark `truncated[list] = true` when the cap hits.

**F. Shadow DOM.** Search inside open shadow roots too, because modern component-based sites hide links and buttons there. Closed shadow roots cannot be read.

**G. Ordering.** Keep document order.

**Check.** You can take any element from any site and, using only your rules, predict what the inspector will output for it.

---

## Part D: Build the extension

### Step 11. Write `manifest.json`

**What.** Create the file in the project root that tells the browser what this extension is.

**Why.** The browser reads only this file to decide how to load the extension, what to show in the toolbar, and what powers to grant. A wrong or missing field means the extension fails to load.

**How.** Create `manifest.json` (it must be at the root, next to `package.json`). Required and chosen fields:

| Field | Value | Explanation |
|---|---|---|
| `manifest_version` | `3` | Selects the current format. Must be a number, not a string |
| `name` | `Boētheia Page Inspector (sample)` | Shown in the extensions list; max 75 characters |
| `version` | `0.1.0` | One to four dot-separated integers; the store requires it to increase on each upload |
| `description` | One sentence on what it does | Shown in the store and extensions page; max 132 characters |
| `action.default_title` | `Inspect this page` | Tooltip on the toolbar icon |
| `action.default_popup` | `popup.html` | Page opened on icon click, path relative to the root |
| `permissions` | `["activeTab", "scripting"]` | See below |

Why exactly these two permissions:
- **`activeTab`**: when the user clicks the extension's icon, the extension gets temporary access to that one tab only. It shows no scary "read all your data on all websites" warning, and access ends when the tab navigates or closes.
- **`scripting`**: lets you call `chrome.scripting.executeScript`.

What you deliberately do **not** add:
- `host_permissions` (would grant standing access to sites)
- `tabs` (not needed; `chrome.tabs.query` for the active tab works under `activeTab`)
- `<all_urls>`, `storage`, `background`, `content_scripts` (not needed yet)

Optional: an `icons` object (16, 48, 128 px PNGs). Without it Chrome shows a default letter icon, which is fine for development.

**Check.** The file is valid JSON (VS Code shows no red squiggles). Chrome will validate it fully in Step 14.

---

### Step 12. Write the page inspector (`src/page-inspector.ts`)

**What.** Create one exported function, `inspectPage`, that returns a `PageSnapshot`.

**Why.** This is the core of the product. It is a separate file so it can later move into `packages/browser-core/page-inspector` without the popup.

**How.**

**12.1 Respect the serialization rule.** `executeScript` turns your function into text and runs it inside the page. So:
- Everything the function needs (constants, helper functions) must be declared **inside** its body.
- It must not reference imports, module-level variables or other functions in the file.
- `import type { ... }` lines at the top are allowed because type imports are erased at compile time.
- Keep `target: ES2022` so the compiler does not insert helper functions outside the body.

**12.2 Inside the function, build these pieces in this order:**

1. **Constants:** the item cap (200), text cap (120), role sets (form roles, landmark roles), the input-type-to-role table, a set of tag names whose text must never be read (script, style, noscript, template, input, textarea, select), and two selectors (candidate elements; landmark ancestors).
2. **Small helpers:**
   - `clean`: collapse whitespace and trim
   - `clip`: shorten with an ellipsis
   - `queryAllDeep`: run `querySelectorAll`, then recurse into every element's open `shadowRoot`
   - `safeUrl`: the URL rules from Step 10 D
   - `isRendered`: the visibility rules from Step 10 A
   - `inViewport`: compares the bounding box with the window size
3. **`getRole`:** Step 10 B.
4. **`landmarkOf`:** walk up with `closest()` until an ancestor whose role is a landmark role is found; return that role or null.
5. **`contentText`:** recursive text reader. For text nodes return the text. For elements: skip the "never read" tags; for descendants (not the starting element) skip `hidden`, `aria-hidden="true"`, and anything whose computed `display` is `none` or `visibility` is `hidden` (this is what stops screen-reader-hidden or CSS-hidden text from appearing in a name); use a child's `aria-label` if it has one; use `alt` for images; add spaces around child elements; cap recursion depth at about 20.
6. **`accessibleName(element, allowContent)`:** the order from Step 10 C. Returns the name and its `NameSource`.
7. **Collectors:** empty arrays for headings, landmarks, links, buttons, form controls, and a `truncated` record, plus an `add` helper that stops at the cap and sets the truncated flag.

**12.3 The single pass.** Query all candidate elements once (using the deep query). For each, skipping duplicates:
1. Skip if not rendered.
2. Compute the role; skip if none.
3. By role:
   - **heading:** level from `aria-level` or the tag; record name and level if the name is not empty
   - **link:** record name, name source, sanitized href, external flag (compare origin to the page's), landmark, in-viewport. Keep links with empty names: an unlabeled link is useful information
   - **button:** name, source, tag, type, disabled (matches `:disabled` or `aria-disabled`), expanded, landmark, in-viewport
   - **form control:** name (no content naming), role, tag, input type, required (property or `aria-required`), disabled, read-only, placeholder, autocomplete hint, landmark, in-viewport. **Never read `.value`, `.checked`, `.selectedOptions`, or any option text.**
   - **landmark roles:** name without content naming; skip unnamed `region` and `form`

**12.4 Return** the snapshot: timestamp, page (title, sanitized URL, `lang`), the lists, truncated.

**Check.**
- `npx tsc` compiles cleanly.
- Open `dist/page-inspector.js`. It must contain **no** `import` line (search for it). If one exists, the injected function will fail in the page.

---

### Step 13. Write the popup page (`popup.html`, `popup.css`)

**What.** Create the small UI shown when the toolbar icon is clicked.

**Why.** The popup is the only visible surface. HTML and CSS are separate from logic so you can change the look without touching behavior. An extension page also has a strict default content-security policy: **no inline scripts**, so the script must be a separate file.

**How.**

`popup.html` (project root) must contain:
1. `<!doctype html>` and `lang="en"` on `<html>`.
2. `<meta charset="utf-8">` (required for characters such as "ē").
3. A `<title>` and a `<link rel="stylesheet" href="popup.css">`.
4. A header with an `<h1>` and two buttons: **Re-inspect** (`id="inspect"`) and **Copy JSON** (`id="copy"`, starts `disabled`).
5. A status paragraph (`id="status"`, `role="status"` so screen readers announce updates).
6. A `<main id="result">` where results will be drawn.
7. At the bottom, `<script type="module" src="dist/popup.js">`. `type="module"` is required because `popup.ts` uses `import`. The path is relative to `popup.html`, which is why `dist/` sits at the root.

`popup.css` (project root) should:
1. Set `color-scheme: light dark` so the popup follows the browser theme.
2. Give `body` a fixed width (about 440px) and a maximum height (about 560px) with vertical scrolling; popups can be at most about 800 by 600px.
3. Style the header as a flex row.
4. Style list rows so name, metadata and URL are visually distinct; give "(no accessible name)" an obvious look (italic, warning color) because unlabeled elements are a finding, not a bug.
5. Make the raw-JSON `<pre>` scroll with a maximum height.

**Check.** Double-click `popup.html` to open it in a browser: you should see the header and buttons (the script will fail to load, which is fine; the extension APIs only exist inside the extension).

---

### Step 14. Write the popup logic (`src/popup.ts`)

**What.** The script that, when the popup opens, runs the inspector in the current tab and shows the result.

**Why.** The popup cannot see the page's DOM. It has to ask the browser to run the inspector inside the page, wait for the answer, then display it.

**How.**
1. **Imports.** `inspectPage` from `./page-inspector.js` (write the `.js` extension even though the source is `.ts`; that is the path the browser will use) and `import type { PageSnapshot }`.
2. **Grab elements** by id: status, result, inspect button, copy button. Keep `lastSnapshot` in a variable (starts as null).
3. **`inspectActiveTab()`:**
   1. Call `chrome.tabs.query({ active: true, currentWindow: true })` and take the first tab.
   2. If it has no `id`, throw an error.
   3. Call `chrome.scripting.executeScript` with `target: { tabId }` and `func: inspectPage`. Do **not** call the function yourself; pass the function itself.
   4. The result is an array (one entry per frame). Take the first entry's `result`. If it is missing, throw an error.
   5. Return it as a `PageSnapshot`.
4. **Rendering.** Build the UI with `document.createElement` and `textContent`. **Never use `innerHTML` with page-derived text.** The snapshot contains text written by whoever controls the website; inserting it as HTML would let a hostile page run script inside your extension popup, which has more privileges than the page.
   - A small helper to create an element with class and text.
   - A `section` helper that creates a `<details>` with a `<summary>` showing the title and count (add "+" if truncated), open by default when there are 1 to 15 rows.
   - A `row` helper: name (or "(no accessible name)"), metadata joined by " · ", optional small secondary line (the URL).
   - Sections: Headings, Landmarks, Links, Buttons, "Form controls (values never read)", then a collapsed Raw JSON block.
5. **`run()`:** set the status to "Inspecting…", disable the Re-inspect button, then `try` to inspect, render, enable Copy, and write a summary line (counts). In `catch`, clear the results and show "Can't inspect this tab: ..." (this is what users see on `chrome://` pages, the Chrome Web Store and other protected pages). In `finally`, re-enable the button.
6. **Wire events:** Re-inspect calls `run`; Copy writes `JSON.stringify(snapshot, null, 2)` to the clipboard and updates the status.
7. **Start:** call `run()` once so the popup shows results as soon as it opens.

**Check.** `npx tsc` compiles with no errors; `dist/popup.js` and `dist/page-inspector.js` both exist.

---

### Step 15. Build

**What.** Compile TypeScript to JavaScript.

**Why.** The browser runs only the JavaScript in `dist/`.

**How.**
1. Run `npm run build`.
2. Fix every error the compiler reports, top to bottom (the first error often causes the rest).
3. During development, run `npm run watch` in a second terminal so each save recompiles.

**Check.** `dist/` contains `page-inspector.js`, `popup.js`, `types.js`. Search `dist/page-inspector.js` for the word `import`: there should be none.

---

## Part E: Run, debug, test

### Step 16. Load the extension into Chrome

**What.** Install your unfinished extension locally ("unpacked").

**Why.** This is the development loop: edit, build, reload, look.

**How.**
1. Open `chrome://extensions` (in Edge: `edge://extensions`).
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked**.
4. Choose the project **root** folder (the one containing `manifest.json`), not `src` or `dist`.
5. Click the puzzle-piece icon in the toolbar and **pin** the extension.
6. Open any normal website, such as a news site or Wikipedia article.
7. Click the extension icon.

**Check.** The popup shows the page title, URL and counts. Try these pages and compare:
- A simple article: expect headings and many links
- A page with a login form: expect form controls with names; type something into a field, re-open the popup, and confirm the typed text appears **nowhere** (also look in Raw JSON)
- `chrome://extensions`: expect the "Can't inspect this tab" message

---

### Step 17. Debug when something is wrong

**What.** Know where each kind of error appears.

**Why.** Extensions have several separate consoles. Looking in the wrong one is the most common time-waster.

**How.**

| Symptom | Where to look |
|---|---|
| Extension fails to load, red "Errors" button on the extensions page | The extensions page: read the manifest error |
| Popup is blank or broken | Right-click the popup, **Inspect**; read the Console |
| Inspector ran but output is wrong | Open the *web page's* DevTools: `executeScript` runs there. Use the Sources tab, or copy the compiled function into the page console and run it |
| Changes do not appear | Rebuild; then click the reload icon on the extension's card; close and reopen the popup |
| Button does nothing | Popup Console: is there a red error? Is `dist/popup.js` loading (Network tab)? |

Tip: keep the popup open while debugging by opening its DevTools (it stays open while DevTools has focus).

**Check.** You can open the popup's DevTools and see its console.

---

### Step 18. Create the test page and automated test

**What.** A hand-made HTML page full of tricky cases, plus a script that checks the inspector's output.

**Why.** Real sites change; your test page does not. It proves privacy rules hold and catches regressions whenever you change the inspector.

**How.**

**18.1 `test/test-page.html`** should include, deliberately:
- A `header` with a skip link and a `nav` with `aria-label`
- A link whose URL has a fake secret in its query string
- A link with CSS-hidden text inside it (expects that text excluded from the name)
- An image-only link with `alt` text
- A `javascript:` link and a `display: none` link
- A `main` with an `h1`, a named `section` (via `aria-labelledby`), and an unnamed `section`
- A named `form` containing: a labeled text input with a pre-filled fake value; a password input inside a wrapping label with a fake value; a textarea with fake text; a `select` with distinctive option text; a search input with a placeholder only; a hidden input with a fake value; a checkbox; a submit button; a button named only by `aria-label` and `aria-expanded="false"`; a disabled submit input with a `value` attribute; a `div role="button"`
- An invisible heading (`visibility: hidden`)
- An `aside` with a label and a `footer` with a `mailto:` link that has a subject parameter
- A custom element with an open shadow root containing a link

Use obviously fake secrets such as `PREFILLED-SECRET-VALUE` so the test can search for them.

**18.2 `test/run-test.mjs`** should:
1. Launch Chromium with Playwright and open the test page, with a fake `?token=abc#frag` added to the address.
2. Read `dist/page-inspector.js`, remove the `export` keyword, and run the function inside the page via `page.evaluate`. This mimics exactly what `executeScript` does (function text sent into the page).
3. **Privacy assertions:** the JSON text must not contain any fake secret, the query token, the fragment, or `alert(`.
4. **Content assertions:** title and URL; list of heading names; presence of the named landmarks and absence of the unnamed region; link names, external flag and landmark context; hidden link absent; shadow-DOM link present; form control names, roles, name sources, required flag; hidden input absent; button states.
5. Print `ALL ASSERTIONS PASSED` on success; Node exits with an error otherwise.

**18.3 Run it:** `node test/run-test.mjs`. Optionally add `"test": "node test/run-test.mjs"` to `package.json` scripts.

**Check.** The final line reads `ALL ASSERTIONS PASSED`. Then deliberately break a privacy rule (for example, let a label include input text), run again, and confirm the test fails; a test that cannot fail proves nothing.

---

## Part F: Review, package, grow

### Step 19. Grow toward the Boētheia architecture

**What.** Understand how this sample becomes the real extension.

**Why.** Your README lays out a larger design. Knowing the mapping avoids rebuilding later.

**How.**

| Sample piece | Becomes | README phase |
|---|---|---|
| `src/page-inspector.ts` | `packages/browser-core/page-inspector` | 05 Page inspection |
| `src/types.ts` | Snapshot types shared with `experience-core/context` | 04 Context engine |
| Popup | `apps/extension/src/sidebar` (a side panel) | 08 AI integration |
| *(not yet built)* Background service worker | `apps/extension/src/background`: detects site, loads experiences, calls the AI | 02, 03, 08 |
| *(not yet built)* Content script | `apps/extension/src/content`: stays in the page, re-inspects when it changes | 05, 06 |
| *(not yet built)* Messaging | `apps/extension/src/messaging`: typed messages between popup, worker and page | 04 |
| *(not yet built)* Element matcher | `browser-core/element-matcher`: finds the WEF target (role + accessible name) in a fresh snapshot | 06 |
| *(not yet built)* Overlay | `apps/extension/src/overlay`: dim page, spotlight, instruction card, Esc to exit | 07 |

Things to plan for:
- **Single-page apps:** the document does not reload when the route changes. You will need a watcher (for example a `MutationObserver` plus URL-change detection) to re-inspect and to remove overlays.
- **Target verification:** the AI must only point at elements present in a real snapshot; never let it invent selectors.
- **Stable references:** to highlight an element later, you will need a way to hold a reference to it (for example an internal map from a snapshot id to the live element) rather than a CSS selector.
- **Iframes:** `executeScript` can target all frames; each returns its own result.

**Check.** You can explain which later phase needs which new extension part.

---

### Step 20. Security and privacy review

**What.** A checklist to run before sharing the extension.

**Why.** An extension runs next to the user's private pages. A small mistake can leak data.

**How.** Confirm each line:

- [ ] Permissions are only `activeTab` and `scripting`
- [ ] No `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval` or `new Function` anywhere in `src/`
- [ ] No `fetch`, `XMLHttpRequest` or other network calls (the sample sends data nowhere)
- [ ] No `.value`, `.checked`, `.selectedOptions` or option text read in the inspector
- [ ] URLs are sanitized (no query string, credentials, script schemes)
- [ ] The test page's fake secrets never appear in output
- [ ] Output lists are capped
- [ ] Nothing is stored (no `storage` permission, no `localStorage` use)
- [ ] `package.json` is `private: true`
- [ ] The extension does nothing until the user clicks the icon

**Check.** Every box is ticked. Search the project (`grep -rn "innerHTML" src/`) for the banned words.

---

### Step 21. Package the extension

**What.** Produce a zip containing only what the browser needs.

**Why.** Stores and sharing need a clean bundle without `node_modules`, source maps, tests or `.git`.

**How.**
1. Run `npm run build` one last time.
2. Make a zip whose **top level** contains `manifest.json` (not a parent folder holding it). Include: `manifest.json`, `popup.html`, `popup.css`, `dist/`, and `icons/` if present.
3. Leave out: `src/`, `test/`, `docs/`, `node_modules/`, `package*.json`, `tsconfig.json`, `.git/`.
4. Name it with the version, for example `boetheia-page-inspector-0.1.0.zip`.
5. Before uploading anywhere, unzip it into a temp folder and **Load unpacked** from there to confirm it works.

**Check.** The unzipped copy loads and inspects a page.

---

### Step 22. Optional: Firefox and publishing

**What.** Notes for other browsers and for stores.

**Why.** Boētheia is meant for the public web, so you will likely want more than Chrome.

**How.**
- **Edge, Brave, Opera:** load the same unpacked folder; they are Chromium-based.
- **Firefox:** supports MV3 with the `chrome.*` namespace for these APIs. Open `about:debugging`, choose **This Firefox**, **Load Temporary Add-on**, select `manifest.json`. For permanent distribution Firefox requires a `browser_specific_settings.gecko.id` entry in the manifest. The `web-ext` tool (`npx web-ext run`) automates testing.
- **Chrome Web Store:** create a developer account (one-time fee), upload the zip, add description, screenshots, a privacy policy and a justification for each permission; review can take days.
- **Edge Add-ons and Firefox Add-ons (AMO)** have their own free submission processes.

**Check.** You know which of these you will do first and what each requires.

---

## Troubleshooting table

| Message or symptom | Likely cause | Fix |
|---|---|---|
| "Manifest file is missing or unreadable" | Loaded the wrong folder, or invalid JSON | Select the folder that directly contains `manifest.json`; check commas and quotes |
| "Cannot access contents of the page / chrome:// URL" | Protected page | Test on a normal website |
| Popup blank, console says "Failed to load module script" | `popup.html` points to the wrong path, or module MIME problem | Confirm `dist/popup.js` exists and the path is `dist/popup.js` |
| "Uncaught SyntaxError: Cannot use import statement" | Script tag missing `type="module"` | Add it |
| "Refused to execute inline script" | Content-security policy forbids inline scripts | Move code to a separate file |
| Injected function throws `X is not defined` | It referenced something outside its own body | Move that helper inside the function |
| Edits have no effect | Forgot to rebuild or reload | `npm run build`, reload on `chrome://extensions`, reopen popup |
| `Cannot find name 'chrome'` | `@types/chrome` missing or `types` not set | Reinstall; check `tsconfig.json` `types` |
| Import not found (TS2307) | Wrote `./file` or `./file.ts` | Write `./file.js` |
| Inspector finds nothing on a site | Content is inside an iframe or closed shadow root | Known limit; see Step 19 |
| Link names include unwanted text | Hidden text not skipped | Check the hidden-descendant rule in `contentText` |

---

## Glossary

| Term | Meaning |
|---|---|
| **Accessible name** | The text assistive technology (screen readers) uses to name an element, such as "Citizen Services" for a link |
| **Role** | The kind of thing an element is (link, button, heading, textbox) |
| **Landmark** | A major page region (navigation, main, banner, contentinfo, search, named regions) |
| **ARIA** | Attributes (`role`, `aria-label`, ...) that add accessibility information |
| **DOM** | The browser's live tree of the page |
| **Shadow DOM** | A hidden sub-tree inside a custom element, used by component frameworks |
| **Isolated world** | A separate JavaScript environment for content scripts that shares the DOM but not variables |
| **Service worker** | An event-driven background script with no window |
| **Serialization** | Converting something (like a function) to text so it can be sent elsewhere |
| **Unpacked extension** | An extension loaded straight from a folder during development |
| **MV3** | Manifest Version 3, the current extension format |
| **WEF** | Website Experience Format, your project's reusable-guidance JSON format |

---

## References

Web addresses change over time. If a link is broken, search the page title on the same site.

### Start here: extension basics

- Chrome for Developers, **Extensions documentation** (home): https://developer.chrome.com/docs/extensions
- Chrome for Developers, **Get started / Hello World**: https://developer.chrome.com/docs/extensions/get-started
- Chrome for Developers, **Manifest file format reference**: https://developer.chrome.com/docs/extensions/reference/manifest
- Chrome for Developers, **Extension service workers**: https://developer.chrome.com/docs/extensions/develop/concepts/service-workers
- Chrome for Developers, **Content scripts** (isolated worlds, injection): https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts
- Chrome for Developers, **The activeTab permission**: https://developer.chrome.com/docs/extensions/develop/concepts/activeTab
- Chrome for Developers, **Declare permissions**: https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions
- Chrome for Developers, **chrome.scripting API**: https://developer.chrome.com/docs/extensions/reference/api/scripting
- Chrome for Developers, **chrome.tabs API**: https://developer.chrome.com/docs/extensions/reference/api/tabs
- Chrome for Developers, **Migrate to Manifest V3**: https://developer.chrome.com/docs/extensions/develop/migrate
- Chrome for Developers, **Extension security / content security policy**: https://developer.chrome.com/docs/extensions/mv3/security

### Cross-browser (Firefox and others)

- MDN, **Browser extensions** overview: https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions
- MDN, **manifest.json reference**: https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json
- MDN, **scripting API**: https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/scripting
- MDN, **Your first extension**: https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Your_first_WebExtension
- Firefox Extension Workshop: https://extensionworkshop.com/
- `web-ext` command reference: https://extensionworkshop.com/documentation/develop/web-ext-command-reference/

### Accessibility: roles, names, landmarks (the heart of the inspector)

- W3C, **Accessible Name and Description Computation (accname)**: https://www.w3.org/TR/accname-1.2/
- W3C, **WAI-ARIA specification**: https://www.w3.org/TR/wai-aria-1.2/
- W3C, **ARIA in HTML** (which element has which implicit role): https://www.w3.org/TR/html-aria/
- W3C WAI, **ARIA Authoring Practices Guide, Landmark regions**: https://www.w3.org/WAI/ARIA/apg/practices/landmark-regions/
- MDN, **ARIA roles**: https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles
- MDN, **Accessibility tree**: https://developer.mozilla.org/en-US/docs/Glossary/Accessibility_tree
- Chrome DevTools, **Accessibility reference** (view the accessibility tree of any page to compare with your output): https://developer.chrome.com/docs/devtools/accessibility/reference

### Web platform APIs used by the inspector

- MDN, **Element.closest()**, **querySelectorAll**, **getBoundingClientRect**, **Window.getComputedStyle**: search each name on https://developer.mozilla.org
- MDN, **Using shadow DOM**: https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_shadow_DOM
- MDN, **HTMLInputElement.labels**: https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/labels
- MDN, **URL API** (for safe URL handling): https://developer.mozilla.org/en-US/docs/Web/API/URL
- MDN, **MutationObserver** (for later single-page-app watching): https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver

### TypeScript and tooling

- TypeScript, **tsconfig reference**: https://www.typescriptlang.org/tsconfig
- TypeScript Handbook: https://www.typescriptlang.org/docs/handbook/intro.html
- `@types/chrome` package: https://www.npmjs.com/package/@types/chrome
- npm, **package.json fields**: https://docs.npmjs.com/cli/configuring-npm/package-json
- Node.js: https://nodejs.org
- Git: https://git-scm.com/doc

### Testing

- Playwright, **Chrome extensions** (loading a real extension in automated tests): https://playwright.dev/docs/chrome-extensions
- Playwright, **Getting started**: https://playwright.dev/docs/intro

### Publishing

- Chrome Web Store, **Publish in the Chrome Web Store**: https://developer.chrome.com/docs/webstore/publish
- Chrome Web Store, **Program policies** (including user-data and privacy rules): https://developer.chrome.com/docs/webstore/program-policies
- Firefox, **Submitting an add-on**: https://extensionworkshop.com/documentation/publish/submitting-an-add-on/
- Microsoft Edge Add-ons, **Publish an extension**: https://learn.microsoft.com/microsoft-edge/extensions-chromium/publish/publish-extension

### Recommended reading order

1. Chrome "Get started" tutorial (build Hello World once, 30 minutes)
2. Manifest reference (skim the fields table)
3. activeTab and scripting API pages
4. Content scripts concept page (to understand what you are *not* using yet)
5. accname spec's "computation steps" section, then ARIA in HTML
6. Return to this guide and follow Steps 3 to 21