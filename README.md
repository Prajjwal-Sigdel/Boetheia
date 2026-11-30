# 🌟 Boētheia

### 🧭 Your AI-powered guide to the web.

> ✨ **Find it. Understand it. Navigate it.**  
> Boētheia aims to make complicated websites easier to understand through contextual AI assistance, live webpage awareness, and interactive visual guidance.

<p align="center">
  <img src="https://placehold.co/1200x300/172554/FFFFFF?text=Bo%C4%93theia+%E2%80%94+Your+AI+Guide+to+the+Web" alt="Boētheia project banner" />
</p>

<p align="center">
  🤖 AI assistance &nbsp;•&nbsp; 🔦 Visual guidance &nbsp;•&nbsp; 🧠 Reusable knowledge &nbsp;•&nbsp; 🌍 Community-powered
</p>

---

## 💡 What is Boētheia?

Boētheia (pronounced *Boe-theia*) is an AI-powered website navigation copilot designed to help people understand and navigate websites—especially complex government portals, service websites, and sites with confusing menus or multi-step processes.

Imagine trying to renew a driving licence online. You may not know which department handles it, where the service is hidden, or which page to open next.

With Boētheia, you could ask:

> 🗣️ “Help me find the driving licence renewal service.”

Boētheia would inspect the page you're viewing, understand your goal, retrieve relevant website knowledge, and guide you through the next steps.

**The key idea: don't just tell users where to go—show them.**

## 😵 The problem

The web contains an enormous amount of useful information, but finding and using it is not always easy.

- 🧩 **Scattered information:** Services and documents are buried across multiple pages.
- 🗂️ **Inconsistent navigation:** Every website has different menus, labels, and layouts.
- 🔍 **Search is not enough:** Search can find a page without explaining what to do once you're there.
- 🧑‍💻 **Unfamiliar processes:** Users may not know what information they need or what each step means.
- 🔁 **Repeated effort:** People often have to rediscover the same navigation path.

Boētheia aims to turn useful navigation knowledge into reusable, guided experiences.

## ✨ How it works

Boētheia follows a context → understand → guide → verify loop:

```text
👤 User describes a goal
          │
          ▼
🌐 Detect the current website
          │
          ▼
🔎 Inspect the live webpage
          │
          ▼
📚 Retrieve relevant experiences
          │
          ▼
🧠 Build context for the AI
          │
          ▼
🤖 AI proposes the next step
          │
          ▼
🛡️ Verify the suggested page element
          │
          ▼
🔦 Show visual guidance
          │
          ▼
➡️ User navigates; repeat
```

### 1. 🌐 Website detection
The extension identifies the website the user is visiting and checks whether Boētheia has relevant experiences for that domain.

### 2. 🔎 Live page inspection
Boētheia inspects the currently rendered webpage and extracts useful information, such as:

- Page title and URL
- Headings and section labels
- Links and buttons
- Relevant form controls (without collecting entered values)
- Accessible names and roles
- Useful surrounding context

It does **not** need to copy an entire website. It inspects the page the user is currently viewing and repeats this as the user navigates.

### 3. 📚 Experience retrieval
Boētheia searches for reusable experiences matching the website and the user's goal. A transport website, for example, might have separate experiences for finding licence services, renewing a licence, checking vehicle registration, and locating official contacts.

### 4. 🧠 Context building
The system combines the user's request, the current page snapshot, and relevant experience data into structured context. The AI does not automatically see the browser; the extension deliberately supplies the information it needs.

### 5. 🤖 AI reasoning
The AI uses this context to suggest a next step in a structured format—for example, identifying the “Driving Licence” link as the next target.

### 6. 🛡️ Target verification
Before guidance is shown or an allowed action is taken, Boētheia checks that the suggested target exists and matches the intended element. The AI should not invent element IDs, selectors, or browser actions.

### 7. 🔦 Visual guidance
The page dims, the relevant element is highlighted, and an instruction card explains what to do. Users remain in control and can exit at any time with **Esc**.

## 🔦 The visual guidance experience

One of Boētheia's defining ideas is a **spotlight guidance overlay**.

1. 🌘 The webpage gently dims.
2. 🎯 The relevant link, button, or section remains visible through a spotlight.
3. ✨ An animated outline draws attention to it.
4. 💬 An instruction card explains the next step.
5. ➡️ The user proceeds, asks a question, or exits.

Example:

> **Step 1 of 3 — Find Citizen Services**  
> Look for the “Citizen Services” link in the website navigation. Select it to see the available services.

The overlay should be temporary and page-scoped. It must be removed when guidance ends or the page is left. Single-page applications need explicit route-change handling because their document may remain loaded.

**Keyboard shortcut:** `Esc` → exit guidance.

## 🧠 Website Experience Format (WEF)

At the heart of Boētheia is the **Website Experience Format (WEF)**: a structured way to describe how to accomplish a particular goal on a particular website.

WEF stores reusable knowledge—not a copy of the website.

Think of it as a recipe:
- 🍳 A recipe describes how to make a dish.
- 🧭 A WEF experience describes how to accomplish a task on a website.

One website can have many experiences because users can have many different goals on that website.

### 📦 What does an experience contain?

| Part | What it describes |
|---|---|
| 🌐 Website | Domain, name, and URL patterns |
| 🎯 Goal | What the user wants to accomplish |
| 📋 Prerequisites | Information or documents the user may need |
| 🪜 Workflow | Ordered steps for reaching the goal |
| 🎯 Targets | Semantic descriptions of links, buttons, or page elements |
| ✅ Verification | How to check whether a step succeeded |
| 💡 Knowledge | Tips, common problems, and alternatives |
| 🧾 Provenance | Where the information came from |
| 🛡️ Trust | Review and testing status |

### 🗂️ Example file structure

Experiences will initially be stored as JSON files. JSON is the storage format; WEF defines the structure and meaning of the data.

```text
data/
└── experiences/
    └── transport.example.gov/
        ├── renew-driving-licence.json
        ├── find-contact-information.json
        └── vehicle-registration.json
```

### 📄 Simplified WEF example

```json
{
  "schema_version": "1.0",
  "id": "exp_renew_driving_licence",
  "version": "1.0.0",
  "title": "Find the driving licence renewal service",
  "website": {
    "domain": "transport.example.gov",
    "name": "Transport Department",
    "url_patterns": ["https://transport.example.gov/*"]
  },
  "goal": {
    "intent": "find driving licence renewal service",
    "description": "Help the user locate the official renewal service.",
    "synonyms": ["renew my licence", "licence renewal"],
    "tags": ["government", "transport", "licence"]
  },
  "workflow": [
    {
      "step_id": "step_001",
      "description": "Find the Citizen Services section.",
      "target": {
        "role": "link",
        "accessible_name": "Citizen Services"
      },
      "action": "highlight",
      "execution_policy": "guide_only"
    },
    {
      "step_id": "step_002",
      "description": "Find the Driving Licence section.",
      "target": {
        "role": "link",
        "accessible_name": "Driving Licence"
      },
      "action": "highlight",
      "execution_policy": "guide_only"
    }
  ],
  "knowledge": {
    "tips": ["Check that you are using the official government website."],
    "common_problems": [],
    "alternatives": []
  },
  "provenance": {
    "type": "manual",
    "sources": []
  },
  "trust": {
    "status": "draft"
  }
}
```

> 📝 This is an illustrative, abbreviated example. Real experiences must follow the complete WEF schema and be tested against the actual website.

### 🔗 Why WEF matters

- 🔄 The same experience can work with different AI providers.
- ✅ Experiences can be validated without calling an AI model.
- 🧪 Workflows can be reviewed and tested independently.
- 🌍 Knowledge can be shared and improved by a community.
- 🧠 Useful navigation knowledge does not need to be rediscovered for every user.

## 🧱 Architecture

Boētheia is planned as a modular system with separate responsibilities:

```text
boetheia/
├── apps/
│   ├── extension/
│   │   └── src/
│   │       ├── background/
│   │       ├── content/
│   │       ├── sidebar/
│   │       ├── overlay/
│   │       └── messaging/
│   └── experience-hub/
│
├── packages/
│   ├── experience-core/
│   │   ├── types/
│   │   ├── schema/
│   │   ├── validation/
│   │   ├── retrieval/
│   │   ├── context/
│   │   ├── repository/
│   │   └── quality/
│   └── browser-core/
│       ├── page-inspector/
│       ├── site-observer/
│       ├── site-map/
│       ├── element-matcher/
│       ├── navigation/
│       └── verification/
│
├── data/experiences/
├── schemas/
├── scripts/
├── tests/
├── docs/
├── package.json
└── README.md
```

| Component | Responsibility |
|---|---|
| 🧠 Experience Core | WEF types, schemas, validation, retrieval, and context |
| 🌐 Browser Core | Page inspection, site observation, element matching, and verification |
| 🧩 Browser Extension | Browser integration, user interface, AI communication, and guidance |
| 🔦 Guidance Overlay | Dimming, spotlight, instruction cards, and keyboard controls |
| 📊 Quality Engine | Automated checks and experience evaluation |
| 🌍 Experience Hub | Future community platform for sharing and discovering experiences |

**Separation of concerns is important:** Experience Core should not depend on a specific browser, UI framework, or AI provider. Browser Core handles the live webpage. The extension coordinates the user experience. The AI layer consumes structured context and returns structured suggestions.

## 🏆 Experience quality and trust

A JSON file that passes schema validation is not automatically a good experience. Boētheia distinguishes **structural validity** from **real-world quality**.

| Dimension | What we ask |
|---|---|
| 🎯 Accuracy | Are the instructions correct? |
| 🪜 Completeness | Does the workflow reach its stated goal? |
| 🧲 Target reliability | Does each target identify the intended element? |
| 🕒 Freshness | Does the experience still match the website? |
| 🧾 Provenance | Are sources and origins documented? |
| 🛡️ Safety | Does it avoid unsafe or unauthorized actions? |
| 💬 Clarity | Can users understand the instructions? |

### 🧪 Evaluation pipeline

1. **Schema validation:** Is the JSON structurally valid?
2. **Semantic validation:** Are step IDs unique? Are targets and actions appropriate?
3. **Automated checks:** Are descriptions, targets, and verification conditions missing?
4. **Human review:** Does the workflow match the live website and reliable sources?
5. **Live testing:** Can a tester follow it and reach the expected result?
6. **Maintenance:** Is it rechecked when the website changes?

### 🏷️ Trust statuses

| Status | Meaning |
|---|---|
| `draft` | Created but not reviewed |
| `community` | Shared by the community; not necessarily verified |
| `tested` | Successfully tested under documented conditions |
| `verified` | Reviewed against defined evidence and criteria |
| `outdated` | Needs rechecking |
| `deprecated` | Should no longer be recommended |

Popularity is not proof of correctness. Trust should reflect evidence, testing, and review—not simply how many people have used an experience.

## 🎙️ Creating and sharing experiences

Boētheia is intended to support a **hybrid authoring approach**.

### ✍️ Manual authoring
Contributors can write an experience directly in WEF. This is useful for documenting a workflow using official instructions or a known navigation path.

### ⏺️ Automatic recording
A user can navigate a website while Boētheia records relevant events, such as page transitions, selected links and buttons, page titles, headings, and user-added notes.

Recording should produce a **draft**, not a publish-ready experience.

### 👀 Review before sharing
Creators should be able to review steps, correct descriptions and targets, remove irrelevant actions, add explanations, check for sensitive information, test the workflow, and export or publish the JSON.

### 🌍 Community knowledge
A future Experience Hub could let users discover, contribute, review, report, and update experiences. The aim is to turn useful discoveries into reusable knowledge that benefits more than the person who made them.

## 🛡️ Safety, privacy, and user control

Boētheia is designed to assist users, not silently take over their browser.

- 🔐 **Data minimization:** Do not collect passwords, payment details, or sensitive form values.
- 🚫 **No arbitrary code execution:** Experiences and AI responses must not inject or execute arbitrary scripts.
- 👀 **Visibility:** Make guidance and proposed actions understandable.
- ✋ **User confirmation:** Keep consequential actions under explicit user control.
- 🧭 **Target verification:** Recheck webpage elements before acting.
- 🧹 **Reliable cleanup:** Remove overlays and event listeners when guidance ends or the page changes.
- ⎋ **Easy exit:** Always provide a visible exit and support Esc.
- 🧾 **Source awareness:** Distinguish official information, user observations, and community contributions.

The initial focus is explaining, locating, highlighting, and guiding—not autonomously submitting forms, making payments, or uploading documents.

## 🛠️ Technology direction

The initial implementation is planned around these technologies. Exact framework and infrastructure choices may evolve.

| Technology | Intended use |
|---|---|
| 🟦 TypeScript | Main application and library language |
| 🌐 HTML / CSS / JavaScript | Browser integration and visual interface |
| 📄 JSON | Initial experience storage |
| 📐 JSON Schema | WEF structure and validation |
| ✅ Ajv | JSON Schema validation |
| 🗄️ IndexedDB | Local storage for user-created experiences |
| 🧩 Browser Extension APIs | Access to the current webpage and extension features |
| 🤖 AI provider APIs | Contextual reasoning and natural-language assistance |

The AI layer should be replaceable. WEF and the workflow engine should remain useful even if the project changes AI providers.

## 🗺️ Development roadmap

Boētheia will be built incrementally, starting with the foundations.

| Phase | Focus | Expected result |
|---|---|---|
| 01 🧱 | WEF foundation | Schema, TypeScript types, sample experiences |
| 02 🗄️ | Local repository | Load, save, and retrieve JSON experiences |
| 03 🔎 | Retrieval engine | Match experiences by domain, page, and goal |
| 04 🧠 | Context engine | Combine page snapshots and experience knowledge |
| 05 🌐 | Page inspection | Extract useful information from live webpages |
| 06 🎯 | Element matching | Match WEF targets to actual page elements |
| 07 🔦 | Visual guidance | Dimming, spotlight, instruction card, Esc |
| 08 🤖 | AI integration | Context-aware structured guidance |
| 09 ⏺️ | Experience recorder | Convert reviewed recordings into WEF drafts |
| 10 🧪 | Quality engine | Automated checks, testing, and trust management |
| 11 🌍 | Experience Hub | Community publishing, discovery, feedback, versioning |

### 🎯 First prototype milestone

Before building the full AI experience, prove that the browser-guidance foundation works:

1. Open a test webpage.
2. Inspect its visible links and buttons.
3. Identify a particular link.
4. Dim the webpage.
5. Highlight the correct link.
6. Display a short instruction.
7. Exit cleanly with Esc.

Once this works reliably, WEF can provide the reusable instructions that tell Boētheia **what** to highlight and **why**.

## 🧑‍💻 Getting started

> 🚧 **Development status:** Boētheia is currently in the planning and architecture stage. Setup instructions will be finalized as the initial codebase is established.

The intended early development workflow:

1. Install Node.js and Git.
2. Create the project workspace.
3. Initialize the TypeScript project.
4. Define the WEF JSON Schema.
5. Create matching TypeScript types.
6. Add sample JSON experiences.
7. Validate experiences with Ajv.
8. Build and test the local repository.
9. Implement retrieval and context building.
10. Begin browser inspection and visual-guidance prototyping.

Planned validation command:

```bash
npm run validate:experiences
```

Additional setup instructions, scripts, and contribution guidance will be added as implementation progresses.

## 🤝 Contributing

Boētheia is intended to grow through both software contributions and shared website knowledge.

Potential contribution areas:

- 🧠 Improving WEF and its schema
- 🧪 Writing validators and quality checks
- 🌐 Building browser inspection tools
- 🎯 Improving semantic element matching
- 🔦 Developing accessible visual guidance
- ⏺️ Building the experience recorder
- 📚 Creating and testing website experiences
- 🌍 Developing the future Experience Hub
- 🛡️ Reviewing safety, privacy, and accessibility

Contribution guidelines will be added when the repository is ready for external contributors.

## 💭 Project principles

1. **🧭 Guide, don't overwhelm.** Make complicated websites easier to understand.
2. **👁️ Show, don't just tell.** Pair explanations with visual guidance.
3. **♻️ Reuse knowledge.** A useful workflow should not need to be rediscovered every time.
4. **✋ Keep users in control.** AI should assist, not silently take over.
5. **🧩 Stay modular.** Keep website knowledge independent from browsers and AI providers.
6. **🏆 Earn trust.** Test experiences, document sources, and keep knowledge current.
7. **🌍 Build together.** Let useful discoveries become reusable community knowledge.

## 🌱 Why the name Boētheia?

**Boētheia** is inspired by the Greek word *βοήθεια* (*boḗtheia*), meaning **help, aid, or assistance**.

That idea captures the purpose of the project: helping people find their way through the web, understand what they are looking at, and move forward with confidence.

---

<p align="center">
  <strong>✨ Boētheia — Making the web easier to navigate, one experience at a time. ✨</strong>
  <br />
  🧭 Find your way. 💡 Understand the page. 🚀 Get things done.
</p>
