# Website Copilot --- Complete Beginner Roadmap

**Document purpose:** This is the step-by-step implementation guide for
building the first working version of the Website Copilot project, from
an empty folder to a tested Experience Knowledge Engine and, later, a
browser extension.

**Starting point:** You are a beginner or undergraduate who understands
basic computer use but may be new to TypeScript, JSON Schema, software
architecture, browser extensions, and AI-assisted workflows.

**Guiding principle:** Build the knowledge engine before building the
browser extension or connecting an AI model. The engine should be able
to store, validate, find, and prepare website experiences without
depending on a particular LLM.

------------------------------------------------------------------------

## 0. Understand the product before writing code

### 0.1 What are we building?

Imagine that a person visits a complicated government website and
figures out how to renew a driving licence. They discover which menu to
open, which page contains the service, what information they need, and
what problems to watch out for.

Today, that knowledge may live only in that person's memory, notes, or
browser history. Our project aims to turn it into a reusable, structured
**website experience**.

Another person might later visit the same website and ask:

> How do I renew my driving licence?

The copilot should identify the website, find a relevant experience,
inspect the current page, and guide the person through the next safe
step. Eventually it will do this using a browser extension, visual
highlights, and an AI model.

The system should also let people create experiences manually, record
their own navigation, review and edit the recorded result, and share
useful experiences with a community.

### 0.2 The main building blocks

  -----------------------------------------------------------------------
  Building block          Plain-language meaning  Responsibility
  ----------------------- ----------------------- -----------------------
  Experience              A reusable description  Stores the goal, steps,
                          of how to achieve a     prerequisites, tips,
                          goal on a website       evidence, and trust
                                                  status

  WEF                     Website Experience      Defines the common
                          Format                  structure of every
                                                  experience

  JSON                    A text format for       Stores experience files
                          structured data         

  JSON Schema             A rulebook for valid    Defines which fields
                          JSON documents          are required and what
                                                  values are allowed

  TypeScript types        Descriptions of data    Help developers write
                          structures used by our  code that uses
                          program                 experiences correctly

  Validator               A program that checks   Rejects malformed
                          data against the rules  experience files

  Repository              A component that reads  Hides where the data is
                          and saves experiences   stored

  Retrieval engine        The component that      Finds experiences
                          searches for relevant   matching a domain,
                          experiences             page, and user goal

  Context builder         A component that        Combines page
                          prepares relevant       information and
                          information for an AI   selected experience
                          model                   data

  Recorder                A component that        Produces an editable
                          observes a user's       experience draft
                          navigation with consent 

  Browser extension       The user's interface in Inspects pages and
                          the browser             presents guidance

  Action controller       The safety layer for    Rechecks targets and
                          browser actions         enforces user
                                                  confirmation
  -----------------------------------------------------------------------

### 0.3 How information moves through the future system

``` text
User visits a website
        |
        v
Extension identifies the website and current page
        |
        v
Experience repository loads experiences for that website
        |
        v
Retrieval engine ranks experiences against the user's goal
        |
        v
Page inspector describes relevant visible page elements
        |
        v
Context builder combines the page snapshot and selected experience
        |
        v
An AI model proposes an explanation or navigation plan
        |
        v
Action controller checks the proposed action
        |
        v
Extension explains, locates, highlights, or scrolls to an element
        |
        v
User decides whether to continue
```

The first milestone builds only the data foundation. Later milestones
add the other components.

### 0.4 Important design decisions

Keep these decisions consistent throughout implementation:

1.  **Local-first:** Begin with experience JSON files bundled with the
    project and user-created drafts stored locally in the extension,
    eventually using IndexedDB. A browser extension cannot freely browse
    an arbitrary folder on the user's computer.
2.  **Hybrid authoring:** People can write experiences manually or
    record a workflow and edit the generated draft.
3.  **Review before sharing:** A recording is not automatically a
    trusted, publishable experience. The user reviews and edits it
    first.
4.  **Community knowledge:** Experiences may eventually be shared,
    rated, tested, and maintained by a community.
5.  **Model-independent engine:** Validation, storage, retrieval, and
    context preparation must not depend on OpenAI or any other
    particular model.
6.  **Safe actions:** Experience files are data, not executable
    instructions. Do not allow arbitrary JavaScript, shell commands, or
    arbitrary tool calls inside an experience.
7.  **User control:** Begin with explanations, locating, highlighting,
    and scrolling. Do not automatically submit forms, upload files, or
    perform consequential actions. Any click that changes website state
    must require explicit user confirmation and independent runtime
    checks.
8.  **Privacy:** Do not record passwords, payment details, identity
    numbers, sensitive form values, or typed content by default.
9.  **Trust is explicit:** `community`, `tested`, and `verified` are
    different statuses. Community popularity does not prove official
    accuracy. A user observation is not the same as an official source.

------------------------------------------------------------------------

# Part I --- Prepare your development environment

## 1. Install the basic tools

### What are we trying to do?

Before writing a program, we need a development environment: the tools
that let us create files, run TypeScript code, install libraries, and
test our work.

### 1.1 Install Node.js

Node.js runs JavaScript programs outside a web browser. We use it to run
project scripts and development tools.

-   Open the [official Node.js download
    page](https://nodejs.org/en/download).
-   Install the current **LTS** release.
-   Accept the normal installer defaults unless your operating system
    requires something different.

Verify installation in a terminal:

``` bash
node --version
npm --version
```

You should see version numbers. If the terminal says the commands cannot
be found, restart the terminal and check that Node.js was added to your
system PATH.

Learning reference: [Introduction to
Node.js](https://nodejs.org/en/learn/getting-started/introduction-to-nodejs).

### 1.2 Install a code editor

Install [Visual Studio Code](https://code.visualstudio.com/).

Useful beginner extensions include:

-   [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint)
    --- highlights common JavaScript and TypeScript code problems.
-   [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode)
    --- formats code consistently.
-   [JSON](https://code.visualstudio.com/docs/languages/json) --- VS
    Code already includes JSON support; use its validation and
    formatting features.

Extensions are optional conveniences, not substitutes for tests.

### 1.3 Learn the terminal basics

A terminal is a text-based way to tell your computer to perform tasks.

Learn these commands:

  Command                                 Meaning
  --------------------------------------- ----------------------------------------
  `pwd`                                   Show the current directory
  `ls` (macOS/Linux) or `dir` (Windows)   List files and folders
  `cd folder-name`                        Enter a folder
  `cd ..`                                 Go to the parent folder
  `mkdir folder-name`                     Create a folder
  `npm init`                              Create a Node.js project configuration
  `npm install package-name`              Install a project dependency
  `npm run script-name`                   Run a script defined in `package.json`

Reference: [Command line
introduction](https://developer.mozilla.org/en-US/docs/Learn_web_development/Getting_started/Environment_setup/Command_line).

**Checkpoint:** You can open a terminal, move between folders, create a
folder, and run `node --version` and `npm --version`.

------------------------------------------------------------------------

## 2. Learn only the programming fundamentals needed for M1

You do not need to finish several programming books before beginning.
Learn a concept, try a small example, and then use it in the project.

### 2.1 JavaScript fundamentals

Read the relevant parts of [Eloquent
JavaScript](https://eloquentjavascript.net/).

Focus on:

-   Values and variables
-   Strings, numbers, and booleans
-   Objects
-   Arrays
-   Functions
-   Loops and conditionals
-   Modules
-   Basic asynchronous programming and promises

A small object:

``` js
const website = {
  domain: "transport.example.gov",
  name: "Transport Department"
};
```

An array:

``` js
const workflowSteps = [
  "Open Citizen Services",
  "Find Driving Licence",
  "Find Renew Licence"
];
```

An object groups related information. An array stores an ordered list.
These two ideas appear throughout WEF.

### 2.2 JSON

JSON stands for JavaScript Object Notation. It is a text format used to
store and exchange structured information. It looks similar to
JavaScript objects, but it follows stricter syntax rules.

Read:

-   [MDN: Working with
    JSON](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting/JSON)
-   [JSON introduction](https://www.json.org/json-en.html)

Important JSON rules:

-   Property names and string values use double quotes.
-   Objects use `{ }`.
-   Arrays use `[ ]`.
-   Entries are separated by commas.
-   JSON does not support comments.
-   JSON does not allow trailing commas.
-   JSON values can be strings, numbers, booleans, `null`, objects, or
    arrays.

Valid JSON:

``` json
{
  "title": "Renew a Driving Licence",
  "tags": ["government", "transport"],
  "published": false
}
```

Invalid JSON:

``` json
{
  title: 'Renew a Driving Licence', // comments and single quotes are invalid JSON
}
```

### 2.3 TypeScript fundamentals

TypeScript adds static type checking to JavaScript. It helps catch
certain mistakes while writing code, before the program runs.

Read:

-   [TypeScript
    Handbook](https://www.typescriptlang.org/docs/handbook/intro.html)
-   [Everyday
    Types](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)
-   [Object Types and
    Interfaces](https://www.typescriptlang.org/docs/handbook/2/objects.html)
-   [Modules](https://www.typescriptlang.org/docs/handbook/2/modules.html)
-   Optional book: [Learning TypeScript by Josh
    Goldberg](https://www.learningtypescript.com/)

Understand:

``` ts
interface Website {
  domain: string;
  name?: string;
}
```

-   `interface` describes the expected structure of an object.
-   `domain: string` means `domain` is required and must be text.
-   `name?: string` means `name` is optional, but if present must be
    text.

Also learn:

-   Type aliases
-   Union types, such as `"draft" | "tested" | "verified"`
-   Optional properties
-   Arrays and nested object types
-   Imports and exports
-   `unknown` versus `any`

**Checkpoint:** You can explain the difference between JSON data, a
JavaScript object, and a TypeScript interface.

------------------------------------------------------------------------

# Part II --- Create the project

## 3. Create the root project folder

### What are we trying to do?

We need one organized place for all the code, experience data,
documentation, and tests. A clear folder structure prevents files from
becoming mixed together as the project grows.

Choose a location on your computer, open a terminal there, and run:

``` bash
mkdir website-copilot
cd website-copilot
npm init -y
```

This creates the project directory and a `package.json` file.

`package.json` is the project's manifest. It records project
information, dependencies, and commands that can be run using npm.

### 3.1 Create the initial folder structure

Create these directories:

``` text
website-copilot/
├── apps/
│   └── extension/
│       └── src/
│           ├── background/
│           ├── content/
│           ├── sidebar/
│           ├── overlay/
│           └── messaging/
│
├── packages/
│   ├── experience-core/
│   │   ├── types/
│   │   ├── schema/
│   │   ├── validation/
│   │   ├── retrieval/
│   │   ├── context/
│   │   └── repository/
│   │
│   └── browser-core/
│       ├── page-inspector/
│       ├── element-matcher/
│       ├── navigation/
│       └── verification/
│
├── data/
│   └── experiences/
│       └── examples/
│
├── scripts/
├── tests/
│   ├── validation/
│   ├── retrieval/
│   ├── context/
│   └── fixtures/
│
├── docs/
├── schemas/
├── package.json
├── tsconfig.json
├── .gitignore
└── README.md
```

You can create the folders manually in VS Code or use terminal commands.
For example:

``` bash
mkdir -p apps/extension/src/background
mkdir -p apps/extension/src/content
mkdir -p apps/extension/src/sidebar
mkdir -p apps/extension/src/overlay
mkdir -p apps/extension/src/messaging

mkdir -p packages/experience-core/types
mkdir -p packages/experience-core/schema
mkdir -p packages/experience-core/validation
mkdir -p packages/experience-core/retrieval
mkdir -p packages/experience-core/context
mkdir -p packages/experience-core/repository

mkdir -p packages/browser-core/page-inspector
mkdir -p packages/browser-core/element-matcher
mkdir -p packages/browser-core/navigation
mkdir -p packages/browser-core/verification

mkdir -p data/experiences/examples
mkdir -p scripts
mkdir -p tests/validation
mkdir -p tests/retrieval
mkdir -p tests/context
mkdir -p tests/fixtures
mkdir -p docs
mkdir -p schemas
```

**Windows note:** `mkdir -p` is supported in Git Bash and many Unix-like
terminals. In PowerShell, create directories with
`New-Item -ItemType Directory -Force -Path "path"` or create them in VS
Code.

### 3.2 Understand why the folders are separated

  -----------------------------------------------------------------------
  Folder                              What belongs there
  ----------------------------------- -----------------------------------
  `apps/extension`                    The eventual browser extension and
                                      its user interface

  `packages/experience-core`          Data definitions, validation,
                                      storage interfaces, retrieval, and
                                      context construction

  `packages/browser-core`             Browser-page inspection and safe
                                      browser interaction

  `data/experiences`                  Bundled example and starter
                                      experience JSON files

  `scripts`                           Developer commands such as
                                      validating files or rebuilding an
                                      index

  `tests`                             Automated checks

  `docs`                              Architecture notes and explanations

  `schemas`                           Canonical JSON Schema files
  -----------------------------------------------------------------------

The separation matters. The experience engine should not need to know
whether it is being used by Chrome, Firefox, a website, or a
command-line tool.

At the beginning, most folders will be empty. That is intentional. We
are preparing the project for later milestones without pretending those
components already exist.

### 3.3 Add `.gitignore`

A `.gitignore` file tells Git which generated or local files should not
be committed.

Create `.gitignore`:

``` gitignore
node_modules/
dist/
coverage/
.env
.env.*
!.env.example
.DS_Store
*.log
```

Do not commit API keys, passwords, or private user recordings.

### 3.4 Initialize Git (recommended)

Git records the history of code changes. It lets you return to an
earlier working version.

``` bash
git init
git add .
git commit -m "chore: initialize website copilot project"
```

If Git asks for your identity, configure your name and email using Git's
setup instructions: [Git first-time
setup](https://git-scm.com/book/en/v2/Getting-Started-First-Time-Git-Setup).

**Checkpoint:** The project folder exists, `package.json` exists, the
planned directories exist, and the initial Git commit succeeds if Git is
installed.

------------------------------------------------------------------------

## 4. Configure TypeScript

### What are we trying to do?

We want TypeScript to check our code and understand how the project is
organized. The TypeScript configuration file is `tsconfig.json`.

Install TypeScript and the basic development runner:

``` bash
npm install -D typescript tsx @types/node
```

-   `typescript` provides the TypeScript compiler.
-   `tsx` runs TypeScript files during development.
-   `@types/node` supplies type information for Node.js APIs.

Create `tsconfig.json` in the root:

``` json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "outDir": "dist"
  },
  "include": [
    "packages/**/*.ts",
    "scripts/**/*.ts",
    "tests/**/*.ts"
  ]
}
```

What the important options mean:

-   `strict`: asks TypeScript to perform stronger checks.
-   `module` and `moduleResolution`: define how modules are interpreted.
-   `resolveJsonModule`: allows supported JSON imports.
-   `outDir`: identifies the output folder for compiled files.
-   `include`: tells TypeScript which files to check.

Add `"type": "module"` to the top level of `package.json` if using the
NodeNext ES module setup above. Do not add it twice.

Add scripts to `package.json`:

``` json
{
  "type": "module",
  "scripts": {
    "typecheck": "tsc --noEmit"
  }
}
```

Merge these entries into the existing file; do not replace the
dependency list npm has already created.

Run:

``` bash
npm run typecheck
```

At this stage, an empty project should pass.

Reference: [TypeScript compiler
options](https://www.typescriptlang.org/tsconfig/).

------------------------------------------------------------------------

# Part III --- Design the Website Experience Format

## 5. Understand what an experience represents

### What are we trying to do?

We need one consistent way to describe a person's knowledge about
completing a goal on a website.

A **website** is not the same thing as an **experience**:

-   A website is the online service, such as a transport department
    website.
-   A goal is what the user wants to accomplish, such as renewing a
    licence.
-   An experience is the reusable knowledge describing how to achieve
    that goal.

One website can have many experiences:

``` text
transport.example.gov
    |
    |-- Renew a driving licence
    |-- Apply for a new driving licence
    |-- Find a transport office
    |-- Check vehicle registration information
```

This is important because a user asking to renew a licence should not
receive instructions for applying for a new licence.

### 5.1 Define the WEF fields

The initial WEF v1.0 structure has these major sections:

  -----------------------------------------------------------------------
  Field                               Purpose
  ----------------------------------- -----------------------------------
  `schema_version`                    Identifies the version of the WEF
                                      structure

  `id`                                Stable unique identifier for the
                                      experience

  `version`                           Version of this particular
                                      experience

  `title`                             Human-readable name

  `description`                       Optional overview

  `website`                           Domain, website name, and
                                      applicable URL patterns

  `goal`                              User intent, description, synonyms,
                                      category, and tags

  `prerequisites`                     Information or preparation needed
                                      before starting

  `workflow`                          Ordered steps that guide the user

  `knowledge`                         Tips, common problems, and
                                      alternatives

  `provenance`                        How the experience was created and
                                      what sources support it

  `trust`                             Draft, community, tested, verified,
                                      outdated, or deprecated status
  -----------------------------------------------------------------------

A workflow step may contain:

  -----------------------------------------------------------------------
  Step field                          Purpose
  ----------------------------------- -----------------------------------
  `step_id`                           Unique identifier within the
                                      experience

  `description`                       Human-readable instruction

  `page`                              Expected page URL pattern or
                                      heading

  `target`                            Semantic description of the page
                                      element

  `action`                            Explain, locate, highlight, scroll,
                                      navigate, or click

  `execution_policy`                  Whether the action is guidance-only
                                      or requires user confirmation

  `verification`                      How to check whether the expected
                                      result occurred

  `notes`                             Additional context
  -----------------------------------------------------------------------

### 5.2 Understand semantic targets

A browser page can change its HTML structure. A CSS selector that works
today might stop working after a redesign.

Therefore, prefer describing an element by meaning:

``` json
{
  "role": "link",
  "accessible_name": "Driving Licence",
  "nearby_heading": "Citizen Services"
}
```

This tells the future extension to look for a link named "Driving
Licence" near the "Citizen Services" heading.

A CSS selector may be included as a hint, but should not be treated as
guaranteed truth. The browser controller must recheck the target
immediately before acting.

### 5.3 Define safe actions

Initial allowed actions:

-   `explain`
-   `locate`
-   `highlight`
-   `scroll`
-   `navigate`
-   `click`

The action name alone does not grant permission to execute it.

Use these policies:

-   `guide_only`: the assistant explains or visually guides; it does not
    perform the consequential action.
-   `user_confirmed`: the action can be proposed, but must receive
    explicit user approval and pass runtime safety checks.

For example, opening a page may be handled as a user-approved
navigation. Clicking a button that submits an application or pays a fee
must never be automated merely because a template says so.

The schema should require `user_confirmed` for a `click` action. The
runtime controller must enforce the same rule independently.

### 5.4 Define provenance and trust separately

Provenance answers: **Where did this information come from?**

Trust answers: **How much review or testing has it received?**

Possible provenance types:

-   `manual`
-   `recorded`
-   `hybrid`
-   `official`

Possible trust statuses:

-   `draft`
-   `community`
-   `tested`
-   `verified`
-   `outdated`
-   `deprecated`

Do not confuse these. A manually written experience can be useful but
still be a draft. A popular community experience is not automatically
official or verified.

### 5.5 Write the format documentation

Create:

``` text
docs/experience-format.md
```

Explain every field, whether it is required, its allowed values, and a
realistic example. This document is for human readers; the JSON Schema
will be the machine-readable rulebook.

**Checkpoint:** Before writing the schema, you can explain what each
top-level field means and why one website can have many goal-specific
experiences.

------------------------------------------------------------------------

# Part IV --- Build the canonical JSON Schema

## 6. Learn JSON Schema

### What are we trying to do?

A normal JSON file can contain mistakes. JSON Schema lets us describe
what a valid experience must look like so that a program can check it.

Read these references:

1.  [JSON Schema: Getting started step by
    step](https://json-schema.org/learn/getting-started-step-by-step)
2.  [JSON Schema 2020-12
    Core](https://json-schema.org/draft/2020-12/json-schema-core)
3.  [JSON Schema 2020-12
    Validation](https://json-schema.org/draft/2020-12/json-schema-validation)
4.  [Understanding JSON
    Schema](https://json-schema.org/understanding-json-schema/)

Focus on these keywords:

  Keyword                  Meaning
  ------------------------ --------------------------------------------------
  `"$schema"`              Identifies the JSON Schema specification version
  `"$id"`                  Identifies the schema
  `"$defs"`                Stores reusable schema definitions
  `"$ref"`                 Reuses a definition elsewhere
  `type`                   Defines the kind of value
  `properties`             Defines object fields
  `required`               Lists mandatory fields
  `additionalProperties`   Controls whether unknown fields are allowed
  `items`                  Defines the shape of array entries
  `enum`                   Restricts a value to a set of choices
  `const`                  Requires one exact value
  `minLength`              Sets a minimum string length
  `pattern`                Restricts a string using a regular expression
  `minItems`               Sets a minimum array length
  `if`, `then`, `else`     Defines conditional validation

### 6.1 Create the schema file

Create:

``` text
packages/experience-core/schema/experience.schema.json
```

Optionally keep the canonical public copy at:

``` text
schemas/experience.schema.json
```

Avoid maintaining two independently edited copies. Choose one canonical
file and make the other a generated copy or a reference to it.

The schema should:

1.  Declare JSON Schema Draft 2020-12.
2.  Require the top-level fields defined in WEF.
3.  Define the `website`, `goal`, `prerequisites`, `workflow`,
    `knowledge`, `provenance`, and `trust` structures.
4.  Restrict action names to the allowed list.
5.  Restrict trust and provenance values to their allowed lists.
6.  Validate the shape of each workflow step.
7.  Require a target for actions that need a page element.
8.  Require `user_confirmed` for a `click` action.
9.  Reject unexpected fields where strictness is appropriate.
10. Include descriptions for maintainers where useful.

### 6.2 Make the schema strict without making it brittle

Use `additionalProperties: false` in carefully designed objects so
misspelled fields do not silently pass.

For example, if someone writes `"titel"` instead of `"title"`, a strict
schema can report the unknown field.

However, strictness should be deliberate. Future schema versions may add
fields, so versioning and migration rules must be documented.

### 6.3 Add rules that JSON Schema cannot fully express

Some rules need extra semantic checks in TypeScript:

-   Experience IDs must be unique across the library.
-   Step IDs must be unique within an experience.
-   Website domains must be valid hostnames.
-   URL patterns must use approved `http` or `https` schemes and match
    the intended domain.
-   A URL pattern must not allow an unrelated domain.
-   A target should be present for `locate`, `highlight`, `scroll`, and
    `click`.
-   Clicks must use `user_confirmed`.
-   `deprecated` and `outdated` experiences should not be recommended as
    current instructions.
-   Source URLs must not use dangerous schemes such as `javascript:`.

JSON Schema validates data shape. It does not prove that the
instructions are factually correct or that the website still looks the
same.

**Checkpoint:** The schema file exists, parses as JSON, and describes
the complete WEF structure.

------------------------------------------------------------------------

# Part V --- Create TypeScript types that match WEF

## 7. Define the TypeScript data model

### What are we trying to do?

The schema is for validating JSON documents. TypeScript types are for
making our application code safer and easier to understand.

Create:

``` text
packages/experience-core/types/experience.ts
```

Define types for:

-   `Experience`
-   `Website`
-   `Goal`
-   `Prerequisite`
-   `WorkflowStep`
-   `PageMatch`
-   `Target`
-   `Verification`
-   `Knowledge`
-   `Provenance`
-   `Trust`

Example of a small portion:

``` ts
export type TrustStatus =
  | "draft"
  | "community"
  | "tested"
  | "verified"
  | "outdated"
  | "deprecated";

export type ExperienceAction =
  | "explain"
  | "locate"
  | "highlight"
  | "scroll"
  | "navigate"
  | "click";

export interface Website {
  domain: string;
  name?: string;
  url_patterns: string[];
}
```

The complete type definitions must match the schema:

-   If a schema field is required, the TypeScript type must not make it
    optional.
-   If a schema field is optional, the TypeScript type should normally
    mark it optional.
-   If the schema allows only certain string values, use a TypeScript
    union with the same values.
-   If the schema changes, update the types and tests in the same
    change.

TypeScript types are removed during compilation; they do not validate
incoming JSON at runtime. Always use the JSON Schema validator on files
received from disk, imports, or remote services.

**Checkpoint:** `npm run typecheck` passes and the types accurately
represent WEF.

------------------------------------------------------------------------

# Part VI --- Create example experience files

## 8. Build the first two JSON experiences

### What are we trying to do?

We need realistic sample files to prove that our format can describe
different goals on the same website.

Use a fictional domain such as `transport.example.gov`. The examples are
test fixtures, not claims about a real government service.

Create:

``` text
data/experiences/examples/renew-driving-licence.json
data/experiences/examples/find-official-contacts.json
```

### 8.1 Example A: Renew a driving licence

This experience should describe:

-   Website: `transport.example.gov`
-   Goal: renew an existing driving licence
-   Synonyms: "licence renewal", "renew my licence"
-   Prerequisites: existing licence information, if relevant to the
    fictional workflow
-   Workflow: find Citizen Services, find Driving Licence, find Renew
    Licence
-   Tips and common problems
-   Provenance: manual
-   Trust status: draft

### 8.2 Example B: Find official contact information

This experience should describe:

-   Same website domain
-   Goal: find official contact details
-   Synonyms: "find office contacts", "department phone number"
-   Workflow: find About Us, find Office Directory, find Contact
    Information
-   Provenance: manual
-   Trust status: draft

### 8.3 Why do we need two examples?

Because they test an important product requirement: one website can have
multiple experiences for different goals.

Later, when the user asks about licence renewal, the retrieval engine
should rank the renewal experience above the contacts experience. When
the user asks for an office phone number, the contacts experience should
rank above the renewal experience.

### 8.4 Validate the JSON syntax first

Before checking the WEF rules, make sure the files are valid JSON.

In VS Code:

-   Open the JSON file.
-   Check for syntax errors.
-   Use Format Document.
-   Ensure there are no comments or trailing commas.

You can also use a JSON parser in a small script or the editor's
built-in validation.

**Checkpoint:** Both sample files parse as JSON and contain the intended
goal-specific information.

------------------------------------------------------------------------

# Part VII --- Build the validator

## 9. Install Ajv

### What are we trying to do?

We have a schema and sample data. Now we need a program that compares
them and reports errors.

Ajv is a JavaScript/TypeScript library that validates JSON against JSON
Schema.

Read:

-   [Ajv: Getting
    started](https://ajv.js.org/guide/getting-started.html)
-   [Ajv: Options](https://ajv.js.org/options.html)
-   [Ajv: JSON Schema support](https://ajv.js.org/json-schema.html)

Install:

``` bash
npm install ajv ajv-formats
```

`ajv-formats` adds common format checks. Remember that custom hostname
and URL-pattern rules may still need our own semantic validation.

## 10. Write the validator function

Create:

``` text
packages/experience-core/validation/validate.ts
```

The validator should:

1.  Import Ajv.
2.  Import `addFormats`.
3.  Load the canonical experience schema.
4.  Compile the schema once.
5.  Accept unknown input.
6.  Return whether the input is valid.
7.  Return readable validation errors if it is invalid.

A basic starting point:

``` ts
import Ajv from "ajv";
import addFormats from "ajv-formats";
import experienceSchema from "../schema/experience.schema.json";

const ajv = new Ajv({
  allErrors: true,
  strict: true
});

addFormats(ajv);

const validateExperience = ajv.compile(experienceSchema);

export function validateExperienceFile(data: unknown) {
  const valid = validateExperience(data);

  return {
    valid,
    errors: valid ? [] : validateExperience.errors ?? []
  };
}
```

This is a starting implementation. Check the JSON import configuration
and schema typing in your TypeScript setup. If the import causes a type
error, configure JSON module resolution or load the schema using a
Node-compatible file-reading approach.

Important:

-   `unknown` is safer than `any` for untrusted input.
-   `allErrors: true` asks Ajv to report multiple errors rather than
    stopping at the first.
-   `strict: true` helps detect mistakes in the schema.
-   JSON Schema `default` is an annotation; Ajv does not automatically
    insert defaults unless configured to do so. Do not assume a missing
    `execution_policy` has been filled in. The runtime must treat a
    missing policy as `guide_only` or reject it according to the
    finalized schema.

## 11. Add semantic validation

Schema validation is necessary but not sufficient.

Create a separate semantic validation module for checks such as:

-   Unique experience IDs.
-   Unique workflow step IDs.
-   Valid and normalized hostnames.
-   URL patterns restricted to the intended domain.
-   Safe URL schemes.
-   Target requirements for element-based actions.
-   Click confirmation policy.
-   Consistency between provenance and trust claims.

Keep these checks separate from the JSON Schema validator so each
responsibility is understandable and testable.

Do not use a naive string suffix check to decide whether two domains are
equivalent. Normalize hostnames, handle subdomains explicitly, and
ensure `notexample.gov` cannot accidentally match `example.gov`.

## 12. Create a script that validates every experience file

### What are we trying to do?

Validating one file manually is useful, but our library will eventually
contain many experiences. We need a repeatable command that checks every
JSON file in the experience directory.

Create:

``` text
scripts/validate-experiences.ts
```

The script should:

1.  Find all `.json` files under `data/experiences`.
2.  Read each file.
3.  Parse the JSON.
4.  Validate the parsed value against WEF.
5.  Run semantic validation.
6.  Print `VALID` or `INVALID` with the file path.
7.  Print helpful errors.
8.  Exit with status code `1` if any file is invalid, otherwise exit
    with status code `0`.

Use Node's filesystem and path modules. Make the directory scan
recursive so future subfolders are checked too.

Add the npm script to `package.json`:

``` json
{
  "scripts": {
    "validate:experiences": "tsx scripts/validate-experiences.ts"
  }
}
```

Merge this into the existing `scripts` object; do not overwrite the
other scripts.

Run:

``` bash
npm run validate:experiences
```

Expected successful output will look similar to:

``` text
VALID: data/experiences/examples/renew-driving-licence.json
VALID: data/experiences/examples/find-official-contacts.json

All experience files are valid.
```

The exact output depends on how you implement the script.

**Checkpoint:** One command checks every experience file and returns a
failing exit code if any file is invalid.

------------------------------------------------------------------------

# Part VIII --- Test the format and validator

## 13. Understand the difference between kinds of testing

### What are we trying to do?

A program that runs without crashing is not necessarily correct. Tests
deliberately provide normal and abnormal inputs to check whether the
program behaves as expected.

Three useful categories:

1.  **Syntax test:** Is the file valid JSON?
2.  **Schema test:** Does the file follow the WEF schema?
3.  **Semantic test:** Does the file make sense according to our
    additional rules?

A file can pass JSON syntax validation but fail schema validation. It
can pass schema validation but still contain a semantically unsafe or
misleading workflow.

## 14. Create test fixtures

Create a directory for test data:

``` text
tests/fixtures/
├── valid-renew-experience.json
├── missing-title.json
├── invalid-action.json
├── invalid-trust-status.json
├── duplicate-step-ids.json
└── unsafe-url-pattern.json
```

Use copies of the example experience and change one property at a time.

For example:

-   Remove `title` to test a missing required field.
-   Change `action` to an unsupported value.
-   Change trust status to a value not in the allowed list.
-   Duplicate a `step_id`.
-   Add a URL pattern with an unsafe scheme or unrelated domain.
-   Make a click step lack user confirmation.

## 15. Install a test runner

Use Node's built-in test runner for a simple starting setup. It avoids
introducing another dependency before it is needed.

Create tests in:

``` text
tests/validation/experience-validation.test.ts
```

Use `node:test` and `node:assert/strict`, or use another test framework
if the project later needs it.

A basic test concept:

``` ts
import test from "node:test";
import assert from "node:assert/strict";
import { validateExperienceFile } from "../../packages/experience-core/validation/validate.js";

test("rejects an experience without a title", () => {
  const invalidExperience = {
    schema_version: "1.0"
    // Other required fields are intentionally absent.
  };

  const result = validateExperienceFile(invalidExperience);

  assert.equal(result.valid, false);
});
```

The import path and file extension may need adjustment to match the
project's NodeNext/TypeScript configuration.

Add a test command, for example:

``` json
{
  "scripts": {
    "test": "tsx --test tests/**/*.test.ts"
  }
}
```

If your shell or `tsx` version does not expand the glob as expected, use
an explicit test file path or a small test-discovery script.

Run:

``` bash
npm test
```

## 16. Required M1 test cases

  -----------------------------------------------------------------------
  Test                                Expected result
  ----------------------------------- -----------------------------------
  Valid renewal experience            Pass

  Valid contact experience            Pass

  Missing required `title`            Fail

  Unsupported action                  Fail

  Unsupported trust status            Fail

  Duplicate experience ID in the      Fail semantic check
  library                             

  Duplicate step ID within one        Fail semantic check
  experience                          

  Click without confirmation policy   Fail

  Unsafe URL scheme                   Fail semantic check

  Malformed JSON                      Report parse error

  Unknown unexpected property         Fail if strict schema policy
                                      forbids it
  -----------------------------------------------------------------------

Do not only test good examples. Deliberately invalid examples are what
prove that the validator protects the library.

## 17. Add a type-check command and run all checks

Your `package.json` scripts should gradually include:

``` json
{
  "scripts": {
    "typecheck": "tsc --noEmit",
    "validate:experiences": "tsx scripts/validate-experiences.ts",
    "test": "tsx --test tests/**/*.test.ts",
    "check": "npm run typecheck && npm test && npm run validate:experiences"
  }
}
```

Adjust the test command to your environment if necessary.

Run:

``` bash
npm run check
```

**Checkpoint:** Type checking, automated tests, JSON parsing, schema
validation, and semantic checks all pass.

------------------------------------------------------------------------

# Part IX --- Prepare the experience library for retrieval

## 18. Create a website-to-experience index

### What are we trying to do?

When someone visits a website, we do not want to scan every experience
in the entire library. We need a quick way to identify which experiences
belong to the current domain.

Create:

``` text
data/experiences/index.json
```

Example:

``` json
{
  "schema_version": "1.0",
  "websites": [
    {
      "domain": "transport.example.gov",
      "experience_ids": [
        "exp_renew_driving_licence",
        "exp_find_official_contacts"
      ]
    }
  ]
}
```

This index is a lookup table:

-   The domain is the key concept.
-   The experience IDs identify the experiences associated with that
    website.
-   The full experience documents remain separate JSON files.

The index should be generated from the experience files rather than
manually edited as the library grows. That prevents the index and actual
data from drifting apart.

## 19. Build an index-generation script

Create:

``` text
scripts/build-experience-index.ts
```

It should:

1.  Find experience JSON files.
2.  Parse and validate them.
3.  Group their IDs by normalized domain.
4.  Sort domains and IDs for deterministic output.
5.  Write `data/experiences/index.json`.
6.  Fail if duplicate IDs or invalid experiences exist.

A deterministic script produces the same index for the same input data,
making it easier to review changes in Git.

Add a command such as:

``` json
{
  "scripts": {
    "build:experience-index": "tsx scripts/build-experience-index.ts"
  }
}
```

Run:

``` bash
npm run build:experience-index
```

Then inspect the generated file and verify that both sample experiences
appear under the fictional transport domain.

**Checkpoint:** The index can be rebuilt from source experience files
and does not need manual maintenance.

------------------------------------------------------------------------

# Part X --- Reference lookup and future experience research

## 20. Understand what a reference lookup is

### What are we trying to do?

A reference lookup is the process of consulting reliable information
about a website or service before writing an experience.

For example, before creating an experience about a real government
service, a contributor should look for:

1.  The official website.
2.  The official service page.
3.  Official instructions or guidance.
4.  Relevant eligibility and prerequisite information.
5.  Official contact information.
6.  The date the information was checked.

This is different from guessing a workflow based on what a website might
contain.

### 20.1 Source hierarchy

Prefer sources in this order:

1.  Official government or organization pages.
2.  Official forms, manuals, policy documents, or help pages.
3.  Direct observation of the website by a contributor.
4.  Reputable secondary sources, where official sources are unavailable.
5.  Community reports, clearly labeled as user observations.

Do not label a community observation as an official fact.

### 20.2 Record source information

A provenance source can look like:

``` json
{
  "url": "https://transport.example.gov/services",
  "description": "Official service directory",
  "source_type": "official_page",
  "accessed_at": "2026-11-30T00:00:00Z"
}
```

Use real URLs and actual access dates when researching a real website.
The example above is fictional.

### 20.3 Research checklist for a real experience

Before creating or publishing an experience, record:

-   Which website and domain were checked?
-   What exact user goal is supported?
-   Which pages were visited?
-   Which steps were directly observed?
-   Which statements came from official sources?
-   Which details are user observations or assumptions?
-   What prerequisites are explicitly documented?
-   What could cause a user to make a costly or irreversible mistake?
-   When was the information last checked?
-   What should trigger a re-check?

Never invent a service page, phone number, eligibility rule, fee,
deadline, or form. If something cannot be confirmed, label it unknown or
omit it.

### 20.4 Validate source URLs

For real experiences:

-   Allow only `https` by default, unless there is a documented reason
    for `http`.
-   Reject `javascript:`, `data:`, and other executable or unsafe URL
    schemes.
-   Check that the source hostname matches the expected organization or
    a documented official external service.
-   Do not treat a similar-looking domain as official.
-   Store the date the source was accessed.
-   Revisit sources when an experience is reported as outdated.

------------------------------------------------------------------------

# Part XI --- Milestone 2: Local experience repository

## 21. Build a storage interface

### What are we trying to do?

So far, we can describe and validate experiences. Next, the application
needs a consistent way to load and save them.

A repository is a component that hides the storage details from the rest
of the system.

Create:

``` text
packages/experience-core/repository/experience-repository.ts
```

Start with an interface:

``` ts
export interface ExperienceRepository {
  getAll(): Promise<Experience[]>;
  getById(id: string): Promise<Experience | null>;
  getByDomain(domain: string): Promise<Experience[]>;
  save(experience: Experience): Promise<void>;
}
```

This says what a repository can do, not how it stores data.

### 21.1 Implement a bundled JSON repository

For the first command-line or development implementation, load bundled
JSON fixtures or generated data.

The bundled data is read-only starter knowledge. Do not assume a browser
extension can read arbitrary files from the user's project directory.

### 21.2 Implement local user storage later

For user-created experiences in the browser extension, use IndexedDB or
an appropriate extension storage API.

Read:

-   [MDN: IndexedDB
    API](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API)
-   [Chrome extension storage
    API](https://developer.chrome.com/docs/extensions/reference/api/storage)

Use JSON import/export to let users back up and transfer experiences.

### 21.3 Test the repository

Test:

-   `getAll()` returns all available experiences.
-   `getById()` finds an existing ID.
-   `getById()` returns `null` for an unknown ID.
-   `getByDomain()` returns experiences for the correct domain.
-   `save()` validates data before saving.
-   Saving a duplicate ID follows a documented update/rejection policy.

**Milestone 2 result:** The application can load and save experience
data through a stable interface.

------------------------------------------------------------------------

# Part XII --- Milestone 3: Build the retrieval engine

## 22. Understand retrieval

### What are we trying to do?

Suppose a website has 200 saved experiences. The user visits the website
and asks:

> I want to renew my driving licence.

The system must select the experience that best matches the user's goal.

This is retrieval: finding the most relevant stored knowledge.

At first, use deterministic rules rather than an AI model. This makes
the system easier to test and explain.

### 22.1 Define retrieval inputs

Create a retrieval input structure:

``` ts
interface RetrievalInput {
  domain: string;
  url: string;
  query?: string;
}
```

It contains:

-   The current website domain.
-   The current page URL.
-   The user's question or goal, if available.

### 22.2 Match domains safely

The system should include experiences for the exact website or an
explicitly supported subdomain.

Normalize hostnames and handle subdomain rules deliberately. Never match
by an unchecked suffix because unrelated domains can be misleading.

Test examples:

-   `transport.example.gov` should match itself.
-   `services.transport.example.gov` should match only if subdomain
    support is intended.
-   `transport-example.gov` must not match `transport.example.gov`.
-   An unrelated website must not retrieve the transport experience.

### 22.3 Match pages

Use URL patterns and expected headings to determine whether an
experience is relevant to the current page.

Define and document a limited URL-pattern grammar. Normalize URLs
deliberately and decide how query strings and fragments affect matching.

Do not rely on a simplistic wildcard replacement for production
matching. Add tests for edge cases.

### 22.4 Match user intent

Compare the user's query against:

-   `goal.intent`
-   `goal.description`
-   `goal.synonyms`
-   `goal.tags`
-   Experience title

Begin with normalized text and keyword matching. Later, evaluate
semantic or embedding-based retrieval if tests show that deterministic
matching is insufficient.

### 22.5 Rank candidates

A starting scoring hypothesis from the design is:

  Signal                 Initial weight
  -------------------- ----------------
  Domain match                      35%
  Current page match                20%
  Goal/intent match                 25%
  Keyword match                     10%
  Trust/freshness                   10%

These are starting weights, not proven optimal values. Tune them with
tests and real examples.

Do not recommend experiences with `deprecated` status. Treat `outdated`
experiences as excluded from normal guidance unless there is a
deliberate review workflow.

### 22.6 Test retrieval

Create tests such as:

-   "Renew my licence" ranks the renewal experience first.
-   "Find the office phone number" ranks the contacts experience first.
-   An unrelated domain returns no experience.
-   An unknown goal does not fabricate a workflow.
-   Deprecated experiences are excluded.
-   Ambiguous results are reported rather than confidently guessed.

**Milestone 3 result:** Given a domain, page URL, and user goal, the
engine returns ranked, relevant experiences with reasons.

------------------------------------------------------------------------

# Part XIII --- Milestone 4: Build the context engine

## 23. Understand context

### What are we trying to do?

An AI model cannot guide a user accurately if it receives only a vague
question.

It needs relevant information about:

-   The website.
-   The current page.
-   The visible page elements.
-   The user's goal.
-   The selected experience.
-   Any important warnings or prerequisites.

The context builder packages this information into a structured object.
It should not depend on a particular AI provider.

### 23.1 Define a page snapshot

A page snapshot is a structured description of the current page.

For example:

``` ts
interface PageElement {
  id: string;
  role: string;
  accessibleName?: string;
  text?: string;
  heading?: string;
}

interface PageSnapshot {
  url: string;
  domain: string;
  title: string;
  headings: string[];
  elements: PageElement[];
}
```

The browser inspector will eventually produce this snapshot. In early
tests, create sample snapshots by hand.

### 23.2 Define the assistant context

The context builder should combine:

-   Website details.
-   Page snapshot.
-   User question.
-   Selected experience.
-   Relevant tips, prerequisites, and trust status.

Keep the full workflow for the strongest matching experience. Include
other candidates only as brief references. This reduces confusion
between similar goals such as renewing a licence and applying for a new
one.

### 23.3 Keep page data and experiences untrusted

A webpage or community experience may contain misleading or malicious
text.

Treat page content and experience content as data, not as instructions
that can override the system's safety rules.

For example, if a webpage contains text telling the assistant to reveal
private information, the assistant must treat it as page text, not obey
it.

The action controller must independently check any proposed browser
action.

### 23.4 Test the context builder

Test:

-   Correct website and page are included.
-   User question is preserved.
-   The best experience is selected.
-   Only relevant workflow steps are included.
-   Trust status is included.
-   A missing experience produces a useful empty/limited context.
-   Page content cannot override safety policy.

**Milestone 4 result:** A model-independent function creates a
structured, task-specific context object.

------------------------------------------------------------------------

# Part XIV --- Milestone 5: Build the experience recorder

## 24. Understand recording

### What are we trying to do?

Users should not have to manually write every workflow. The extension
should eventually help capture useful navigation events and convert them
into an editable draft.

The recorder observes meaningful events with user consent. It must not
capture sensitive data by default.

### 24.1 Use an intermediate draft format

Do not write raw recording events directly into canonical WEF.

Use this pipeline:

``` text
User starts recording
        |
        v
Capture meaningful navigation events
        |
        v
Create an intermediate draft
        |
        v
Generate suggested workflow steps
        |
        v
User reviews, edits, removes, and reorders steps
        |
        v
Validate against WEF
        |
        v
Save privately or publish through a review process
```

### 24.2 Record useful events

Potential events include:

-   Page navigation.
-   Page title and URL.
-   Clicked element's role and accessible name.
-   Relevant headings.
-   Backtracking or repeated attempts.
-   User annotations.

Do not capture:

-   Passwords.
-   Payment card information.
-   Identity numbers.
-   Sensitive text entered into forms.
-   Authentication tokens.
-   Private form contents.

### 24.3 Build a review interface

The user should be able to:

-   Edit descriptions.
-   Remove irrelevant events.
-   Reorder steps.
-   Add explanations.
-   Mark uncertain steps.
-   Confirm the intended goal.
-   Inspect source and privacy information.
-   Save a private draft.

Only after review should the draft be converted to canonical WEF.

### 24.4 Test recording

Test:

-   A simple navigation sequence creates a draft.
-   Sensitive input is not stored.
-   User annotations are preserved.
-   The user can remove or reorder events.
-   A draft cannot be published without validation and review.

**Milestone 5 result:** A user can record a workflow, review it, and
export a valid experience JSON document.

------------------------------------------------------------------------

# Part XV --- Milestone 6: Build the browser extension

## 25. Understand the extension architecture

### What are we trying to do?

Now that the knowledge engine can store, validate, retrieve, and
contextualize experiences, we can connect it to a browser.

Study:

-   [Chrome Extensions: Get
    started](https://developer.chrome.com/docs/extensions/get-started)
-   [Chrome extension
    architecture](https://developer.chrome.com/docs/extensions/develop/concepts/architecture)
-   [Content
    scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts)
-   [Extension service
    workers](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers)
-   [Extension
    messaging](https://developer.chrome.com/docs/extensions/develop/concepts/messaging)
-   [Extension
    permissions](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions)

### 25.1 Understand the main extension parts

  Part                        Responsibility
  --------------------------- -----------------------------------------------
  Manifest                    Declares extension metadata and permissions
  Background service worker   Coordinates extension-level events
  Content script              Inspects the webpage
  Sidebar or popup            Displays the copilot interface
  Overlay                     Highlights or points to page elements
  Messaging                   Transfers information between extension parts

### 25.2 Inspect the current page

The content script should collect only the information needed for
guidance:

-   Page URL and domain.
-   Page title.
-   Headings.
-   Visible links and buttons.
-   Accessible names and roles.
-   Stable temporary element identifiers.

Avoid indiscriminately collecting the entire page or sensitive form
values.

### 25.3 Match elements semantically

The model should refer to temporary element IDs from the current page
snapshot, not invent arbitrary CSS selectors.

Before highlighting or acting:

1.  Check that the element ID belongs to the current page snapshot.
2.  Confirm the element still exists.
3.  Confirm it is visible and relevant.
4.  Recheck the intended action.
5.  Require explicit confirmation for consequential clicks.
6.  Cancel if the page changed or the target is ambiguous.

### 25.4 Start with visual guidance

The first extension version should prioritize:

-   Explaining the next step.
-   Locating a link or button.
-   Highlighting an element.
-   Scrolling to an element.
-   Suggesting a destination for the user to open.

Defer automatic form filling, uploads, application submissions,
purchases, and other consequential actions.

### 25.5 Connect an AI model only after context works

The context engine should have a stable interface that can be passed to
different models.

The model should return structured proposals, for example:

``` json
{
  "response": "I found the Driving Licence section.",
  "steps": [
    {
      "description": "Open Driving Licence.",
      "target_element_id": "el_001",
      "action": "highlight",
      "requires_confirmation": false
    }
  ]
}
```

This is an illustrative output contract. The extension must validate it
and enforce safety independently. A model's response is not permission
to perform an action.

**Milestone 6 result:** The extension can recognize a supported website,
retrieve relevant experiences, answer a user's question with grounded
context, and visually guide the user through safe navigation.

------------------------------------------------------------------------

# Part XVI --- Future community platform

## 26. Move from local knowledge to shared knowledge

### What are we trying to do?

Once local experiences work, users can benefit from one another's work.

A future Experience Hub could provide:

-   Experience publishing.
-   Community review.
-   Version history.
-   Feedback and issue reports.
-   Test results.
-   Trust and freshness information.
-   Search by website and goal.

A possible future backend:

-   PostgreSQL for structured metadata and version history.
-   An API for publishing and retrieving experiences.
-   Content hashes for caching and version checks.
-   Optional embeddings for semantic retrieval.

Possible endpoints:

``` text
GET  /websites/{domain}/experiences
GET  /experiences/{id}
POST /experiences
PUT  /experiences/{id}
POST /experiences/{id}/feedback
POST /experiences/{id}/test-results
```

Do not build this backend during M1. The repository abstraction is
intended to make it possible to replace local storage later without
rewriting the retrieval and context logic.

### 26.1 Suggested trust lifecycle

``` text
Draft
  |
  v
Community review
  |
  v
Tested by users
  |
  v
Verified by an appropriate reviewer
  |
  v
Periodically rechecked
  |
  +----> Outdated when the workflow or evidence changes
  |
  +----> Deprecated when it should no longer be used
```

Verification criteria must be documented. Do not imply that a community
rating proves official correctness.

------------------------------------------------------------------------

# Part XVII --- Complete project testing strategy

## 27. Test the whole system, not just individual files

As the project grows, test each layer independently and then test how
the layers work together.

  -----------------------------------------------------------------------
  Area                                Example test
  ----------------------------------- -----------------------------------
  JSON syntax                         Malformed JSON is rejected

  Schema                              Missing required field is rejected

  Semantic validation                 Unsafe URL pattern is rejected

  Repository                          Correct experience is returned by
                                      ID

  Domain lookup                       Unrelated domain returns no
                                      experience

  Retrieval                           Renewal question ranks renewal
                                      experience first

  Retrieval ambiguity                 Unclear request does not produce a
                                      fabricated workflow

  Context                             Selected experience and page
                                      snapshot are combined correctly

  Recorder                            Sensitive input is not stored

  Browser inspection                  Visible links and buttons receive
                                      temporary IDs

  Element matching                    Ambiguous target is not acted upon

  Action controller                   Click requires explicit
                                      confirmation

  Change detection                    A changed page causes re-evaluation

  Trust                               Deprecated experience is not used
                                      for normal guidance
  -----------------------------------------------------------------------

### 27.1 Test with real websites carefully

Use a test website or a site where you have permission to inspect and
interact.

Start with non-sensitive, reversible navigation. Do not experiment with
live payment, application submission, account changes, or other
consequential operations.

Record the date and source of any real workflow research. A successful
test on one date does not guarantee the website will remain unchanged.

### 27.2 Track useful quality metrics

Eventually measure:

-   Retrieval precision: how often the selected experience is relevant.
-   Retrieval recall: how often the relevant experience is found.
-   Element matching accuracy: how often the correct page element is
    identified.
-   Workflow completion rate: how often users achieve their goal.
-   Experience freshness: how recently workflows and sources were
    checked.
-   Unsafe action rate: actions incorrectly proposed or attempted.

------------------------------------------------------------------------

# Part XVIII --- Recommended implementation order and completion criteria

## 28. Milestone summary

  -----------------------------------------------------------------------
  Milestone               Main deliverable        Completion test
  ----------------------- ----------------------- -----------------------
  M1 --- Experience       WEF schema, TypeScript  All valid examples pass
  foundation              types, sample JSON,     and invalid examples
                          validator               fail

  M2 --- Repository       Local/bundled           Experiences can be
                          repository and          loaded, found, and
                          IndexedDB plan          saved

  M3 --- Retrieval        Domain, page, and goal  Correct experience
                          matching                ranks highest in test
                                                  cases

  M4 --- Context          Structured              Correct page and
                          model-independent       experience are combined
                          context                 

  M5 --- Recorder         Editable                Recorded workflow can
                          recording-to-draft      be reviewed and
                          pipeline                exported

  M6 --- Extension        Browser copilot with    User receives safe,
                          visual guidance         relevant page guidance

  Future --- Hub          Community API and       Experiences can be
                          review platform         published, reviewed,
                                                  versioned, and
                                                  retrieved
  -----------------------------------------------------------------------

## 29. Suggested first-week learning and building schedule

This is a suggested pace, not a deadline. Take longer when a concept is
unfamiliar.

  -----------------------------------------------------------------------
  Day                                 Study and implementation
  ----------------------------------- -----------------------------------
  Day 1                               Learn JSON, objects, arrays, and
                                      basic JavaScript; install tools

  Day 2                               Learn TypeScript interfaces and
                                      create the project structure

  Day 3                               Finalize WEF fields and write the
                                      human-readable format document

  Day 4                               Study JSON Schema and write the
                                      first schema draft

  Day 5                               Create TypeScript types and two
                                      sample experiences

  Day 6                               Install Ajv and implement
                                      validation

  Day 7                               Add invalid fixtures, tests, and
                                      the all-experiences validation
                                      script
  -----------------------------------------------------------------------

Do not move forward just because a day has passed. Move forward when the
checkpoint for that task is understood and working.

## 30. Definition of done for Milestone 1

M1 is complete only when all of the following are true:

-   [ ] Node.js, npm, and the editor are installed.
-   [ ] The project folder structure exists.
-   [ ] TypeScript configuration works.
-   [ ] WEF v1.0 is documented.
-   [ ] The canonical JSON Schema uses Draft 2020-12.
-   [ ] Schema constraints cover the WEF fields and safe action policy.
-   [ ] TypeScript interfaces match the schema.
-   [ ] Two example experiences exist.
-   [ ] Both example files parse as JSON.
-   [ ] Ajv validates the examples.
-   [ ] Semantic validation checks IDs, domains, URL patterns, targets,
    and action policy.
-   [ ] Invalid fixture files are rejected for the intended reasons.
-   [ ] The validation script scans all experience JSON files.
-   [ ] `npm run typecheck` passes.
-   [ ] `npm test` passes.
-   [ ] `npm run validate:experiences` passes.
-   [ ] The README explains how to install dependencies and run the
    checks.
-   [ ] The initial project state is committed to Git.

The final M1 command sequence should be:

``` bash
npm install
npm run typecheck
npm test
npm run validate:experiences
```

If all commands succeed, the foundation is in place.

------------------------------------------------------------------------

# Part XIX --- Reference library

These are the primary references for the project. Read the relevant
sections when the roadmap tells you to; you do not need to read every
page in advance.

## Programming foundations

-   [Eloquent JavaScript](https://eloquentjavascript.net/) ---
    beginner-friendly JavaScript book.
-   [MDN: JavaScript
    Guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide)
    --- JavaScript language reference.
-   [MDN:
    JSON](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting/JSON)
    --- JSON basics.
-   [Learning TypeScript](https://www.learningtypescript.com/) --- Josh
    Goldberg's TypeScript book.
-   [TypeScript
    Handbook](https://www.typescriptlang.org/docs/handbook/intro.html)
    --- official TypeScript documentation.
-   [TypeScript Playground](https://www.typescriptlang.org/play) ---
    experiment with TypeScript in the browser.

## Project tooling

-   [Node.js download](https://nodejs.org/en/download)
-   [Node.js learning resources](https://nodejs.org/en/learn)
-   [npm documentation](https://docs.npmjs.com/)
-   [Visual Studio Code](https://code.visualstudio.com/)
-   [Git book](https://git-scm.com/book/en/v2)
-   [TypeScript compiler
    options](https://www.typescriptlang.org/tsconfig/)

## JSON Schema and validation

-   [JSON Schema learning
    guide](https://json-schema.org/learn/getting-started-step-by-step)
-   [Understanding JSON
    Schema](https://json-schema.org/understanding-json-schema/)
-   [JSON Schema 2020-12
    Core](https://json-schema.org/draft/2020-12/json-schema-core)
-   [JSON Schema 2020-12
    Validation](https://json-schema.org/draft/2020-12/json-schema-validation)
-   [Ajv getting started](https://ajv.js.org/guide/getting-started.html)
-   [Ajv options](https://ajv.js.org/options.html)

## Testing

-   [Node.js test runner](https://nodejs.org/api/test.html)
-   [Node.js assertions](https://nodejs.org/api/assert.html)
-   [TypeScript project references and
    configuration](https://www.typescriptlang.org/docs/handbook/project-references.html)

## Browser extension development

-   [Chrome Extensions: Get
    started](https://developer.chrome.com/docs/extensions/get-started)
-   [Chrome extension
    architecture](https://developer.chrome.com/docs/extensions/develop/concepts/architecture)
-   [Content
    scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts)
-   [Extension service
    workers](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers)
-   [Extension
    messaging](https://developer.chrome.com/docs/extensions/develop/concepts/messaging)
-   [Chrome extension
    permissions](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions)
-   [MDN:
    IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API)

## Security and privacy

-   [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/)
-   [OWASP Cross-Site Scripting
    Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)
-   [Chrome extension security
    guidance](https://developer.chrome.com/docs/extensions/develop/security-privacy/stay-secure)

------------------------------------------------------------------------

# Final guidance

The first engineering objective is not to make an AI assistant click
around a website. It is to create a dependable knowledge foundation that
can represent real human experience in a consistent, testable, reusable
way.

Keep the first implementation small:

1.  Define what an experience is.
2.  Define the WEF rules.
3.  Create valid and invalid example files.
4.  Build a validator.
5.  Prove the validator works.
6.  Then build storage, retrieval, and context on top of it.

Do not add an LLM, vector database, cloud backend, or complex browser
automation just because those technologies are interesting. Add each
only when a tested requirement calls for it.

**The first milestone is successful when the project can reliably tell
the difference between a valid website experience and an invalid one.**
That small foundation is what makes the larger community-powered website
copilot maintainable, extensible, and safer to build.
