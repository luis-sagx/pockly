# Automations workspace usability

Keep Automations inside Flow and improve the desktop and mobile builder in English and Spanish. Make the starting choice clear, guide the user through the workflow, and retain saved workflows, JSON import and export, batch controls, history, and results. Local repository changes only.

- [x] UX1 — Implemented starting choices, editor hierarchy, actionable empty and disabled states, and responsive styling. Delegated direct: template, styles, state and bilingual copy.
- [x] UX2 — Flow unit tests 21/21, existing Automations browser tests 4/4 with local Chrome, production build generated 18 routes. Reviewed Spanish browser captures at 1440 px and 390 px, corrected mobile title wrapping and recaptured. Build retains existing ZIP dependency warnings.
- [x] UX3 — Prepared workflows focus execution with configuration collapsed. Blank workflows open configuration. Preserved native keyboard access and disclosure state on resume. Delegated direct: component state, template, bilingual copy, and browser coverage. Production build generated 18 routes. All 5 Automations browser scenarios passed against the local static build after retrying with a working server. Checked the Spanish layout at 1440 px and 390 px.

TDD off (existing Flow task record). Browser runner: Playwright in `productivity/`. Delivery strategy: single PR consistent with the current feature branch; no remote delivery requested. Forecast about 400 authored lines. Engram mirror pending: local Engram database is read only from this runtime.

The template diff exceeds the forecast because the existing controls sit inside new library and editor branches. Deliver this behavior as one work unit. Next step: preview the update using the Flow project.

Verified work unit: `8d5e89a`.
Prepared workflow follow-up: `ea8c751`.
