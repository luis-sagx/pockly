# Account action hierarchy

Make ordinary sign-out easy to find after signing in to Flow. Keep account deletion available behind an explicit disclosure. Preserve English and Spanish, keyboard access, and the existing confirmation by email.

- [x] AC1 — Moved sign-out to the account header, separated all-device sign-out, and put removal controls behind a closed disclosure. Delegated direct: account template, bilingual copy and the browser test.
- [x] AC2 — Production build generated 18 routes. Browser test passed against isolated local Amplify and Mailpit, covering visible sign-out, collapsed deletion, keyboard opening, and the full email confirmation flow. Reviewed Spanish captures at 1440 px and 390 px.

Local work only. TDD is off per the Flow feature record. Browser runner: `pnpm exec playwright test tests/e2e/account-local.spec.ts` from `productivity/`. Delivery strategy: single PR consistent with the feature branch. Forecast under 250 authored lines. Engram mirror pending because this runtime cannot write to the project memory database.

Verified work unit: `a1a924f`.
