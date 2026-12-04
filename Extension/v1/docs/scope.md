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