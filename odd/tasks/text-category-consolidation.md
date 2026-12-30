# Text category consolidation

## Objective

Move the public text tools into the landing Angular application under `/text/...` and `/es/text/...`. Redirect old text subdomain tool URLs to the corresponding canonical pages after those pages are part of the landing app.

## Scope and constraints

- Keep Angular and the existing landing and text projects.
- Preserve the four text tools, English and Spanish content, SEO metadata, responsive layout, and direct-link refresh behavior.
- Use `https://pockly.uk` as the canonical destination host, following the user's original domain and the prior proposed URL examples.
- Do local code changes only. Vercel settings, production deployments, and DNS remain untouched.
- Keep `text.pockly.uk` working for remaining tools and redirect only migrated tool routes.
- TDD mode is off per the existing project task record. Landing and text test runner: `pnpm test --watch=false`, run from each app directory.
- Route: delegated direct. Mapping trigger fired because the change spans multiple routes, components, translations, SEO configuration, and deployment config. Writer trigger fired because implementation touches multiple non-trivial files.

## Tasks

- [x] T1 — Migrate all four text tools into lazy landing routes with bilingual content and links, preserving behaviors and page metadata. Landing navigation includes category and tool links on desktop and mobile.
- [x] T2 — Add exact old-host redirects for each migrated English and Spanish route, keeping other text routes served by the text project. The Vercel config parses as JSON.
- [x] T3 — Run landing and text tests and production builds. Landing tests 9/9 and build prerenders 22 routes. Text tests 2/2 and build prerenders 12 routes. `git diff --check` passes. These checks verify app compilation and static routes. HTTP redirects were not exercised against Vercel because no deployment was authorized.

## Acceptance criteria

- Landing serves `/text`, `/text/word-count`, `/text/text-case`, `/text/diff-checker`, `/text/password-generator` and the equivalent `/es/text/...` routes.
- Each URL loads directly and survives browser refresh. Navigation and category links point to the new canonical pages.
- Old `text.pockly.uk` routes for migrated tools return permanent redirects to `https://pockly.uk` equivalents. Non-migrated text URLs continue to work.
- Existing language behavior, SEO metadata, responsive layout, and tool functionality remain intact.
- Landing and text tests and builds pass, or any pre-existing failures are documented.

## Progress

- Explored the existing apps. The landing app owns marketing routes and shell. Text has four tools with bilingual routes. The components depend on text-local content and translation configuration, so the migration needs to carry those dependencies or move them into shared code.
- Work unit commit `ee2b6b0` contains the verified migration. Delivery follows the existing feature branch's single-PR strategy, with no PR created. Engram mirror unavailable in this runtime and remains pending sync.
- Next step: publish through the user's normal Vercel workflow after reviewing the production deployment. No Vercel deployment or domain changes were made here.
