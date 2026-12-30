# Pockly Automations and Amplify Gen 3

## Objective and scope

Ship local-first linear automations and an opt-in Gen 3 account area in Flow. Keep the seven Angular deployables, existing English and Spanish routes, public tools, and current Vercel/DNS configuration. The user authorizes local implementation and work-unit commits. The user confirmed there are no real Supabase users and authorized removing Supabase from the codebase. Amplify Gen 3 is the only backend. AWS provisioning, deployment, DNS changes, paid resources and deletion of remote resources require separate authorization.

## Design constraints

- Use the existing pnpm workspace; extract reusable transformations where existing tools can consume the same code.
- Execute files, text and image operations locally; persist workflow definitions and bounded, content-free run metadata. Guest and account storage use independent namespaces. Import local data only on request. Sensitive tool content and the scratchpad stay on device.
- Use the official Gen 3 JavaScript client, managed auth, time-ordered PostgreSQL migrations, isolated environments, and authenticated owner-only RLS. Readiness requires verifying identity, limits, auth and data API behavior in an isolated Basic preview before any production decision.
- TDD switch: no project/session switch found, routine unit and integration checks run as requested. App runner is `pnpm test --watch=false` per app. RDD is off by default and the status CLI is unavailable; no native review initiated.
- Delivery: single-pr strategy if delivery is authorized later. One branch, incremental commits and no PR now. Initial forecast ~2,300 authored lines, excluding lockfile. The feature spans a typed engine, UI, backend and tests; coherent slices may exceed the 400-line heuristic. Count commits as completed.

## Tasks

- [x] A1 — Typed registry and local runner. Delegated direct (mapping 7 apps; writer across engine, shared adapters and tests). Validate linear step compatibility and JSON proposals, use the same transformations in source tools where practical, bound batch concurrency and memory, support cancellation/progress and test failures. Commit `3aa14b3`. Shared build passed, Flow core 8/8, text and JSON Angular suites 2/2 each and their static builds passed.
- [x] A2 — Flow builder and local library. Delegated direct (route, view, assets and IndexedDB). English/Spanish builder, configurable steps, templates in five categories, local drafts and metadata, individual/ZIP export and keyboard-accessible reorder. Commit `95a7eed`. Flow tests 21/21, static build 18 routes, browser tests 4/4.
- [x] A3 — Gen 3 definitions and authorization. Delegated direct (SQL, config and tests). Normalized records, account deletion cascades, grants, RLS, expected revisions and idempotency. Three migrations passed PGlite (6 tests) and official local Gen 3/Mailpit integration (1 test). Recovery check: all three migrations applied to an isolated official local Gen 3 backend, then `local reset` replayed all three successfully with the retained private trigger function. Coverage includes anonymous and cross-account access, password recovery, deletion, CAS and retry.
- [x] A4 — Optional accounts and sync. Delegated direct (SDK, routes and persistence). Registration, login, recovery, profile, preferences, favorites, confirmed deletion and device sync with conflict handling and storage isolation. Commit `95a7eed`. Cloud service tests passed 6/6; browser account flow passed against official local Gen 3 and Mailpit, including emailed deletion confirmation.
- [x] A6 — Remove Supabase and connect existing productivity features to the Gen 3 account. Delegated direct (mapping across apps, writer across services, routes, package manifests and fixtures). Commit `95a7eed`. Removed direct dependency, active auth and storage services, old functions and retired text-note auth UI. Existing guest board and habits work locally and can opt into separately scoped account sync. Push reminders became in-app reminders.
- [x] A5 — Verification, CI and documentation. Delegated direct (README, CI and browser checks). Commit `95a7eed`. README and least-privilege GitHub Actions workflow added. All seven app tests and static builds passed. Flow E2E passed 4/4, account E2E passed 1/1, PGlite 6/6, official Gen 3 local E2E 1/1.

## Evidence and recovery

- Branch point `721582c`; work branch `feat/pockly-automations-gen3`.
- CodeGraph index absent and `gentle-ai` initializer unavailable; workspace mapped read-only by delegate with file inspection.
- Baseline Angular tests passed in landing, text, json, url and calculator. Existing suites fail in image (9) and productivity (1) due to test providers.
- Engram mirror topic `odd/pockly-automations-gen3/tasks`, project `pockly`.
- Setup commit `b134bb8`: Amplify SDK, ZIP and test dependencies. Removed the Flow-wide third-party script to protect browser sessions.
- Authored changes across A1 and integration exceed the 400-line planning heuristic; the work spans independent engine, builder, SQL/backend, account, legacy removal and verification slices.
- The local AWS CLI and Docker verification required no AWS credentials and made no remote AWS changes.
- 2026-12-30 local recovery: user reset the disposable local data after a migration checksum mismatch. `CREATE OR REPLACE FUNCTION` fixed migration replay when Amplify retained the private schema. Verified using an isolated temporary local backend and reset. Engram mirror could not be updated from this runtime and remains pending sync.
- Recovery fix commit: `8fc055c`.
- Amplify’s remaining cross-host token-mode behavior requires an authorized deployed preview. No AWS app, production deploy, DNS change, or GitHub Actions run was performed. AWS deploy commands and their current cost controls are documented for a later authorized preview.
