# AGENTS.md

Guidance for anyone, human or coding agent, working on this repository. Documentation is written in English; user-facing strings in the app are Spanish.

## Project at a glance

Advienté is a tea advent calendar: one day per participant from 1 December (25 in 2025), one tea per day, each day owned by one person who writes a short story and brewing notes. Everyone else guesses the tea and the author, and a ranking is built from those guesses. The app is live with real users; the 2026 edition is being prepared on top of the 2025 code.

- **Stack:** Next.js 16 (App Router, Turbopack), React 19, TypeScript 5, Tailwind CSS 4 + daisyUI 5, Prisma 7 with `@prisma/adapter-pg` on PostgreSQL (Neon), better-auth, Cloudinary, Resend, Sentry, Vitest 4.
- **Hosting:** Vercel. `main` deploys to production, `develop` deploys to the persistent preview `staging-adviente.vercel.app`, every other branch gets a PR preview. Neon creates a database branch per preview (`preview/<git-branch>`).

## Toolchain

Versions are pinned so that local, CI and Vercel build the same way. Vercel builds with Node 24 and pnpm 10 (pnpm 11+ is not supported there), so do not bump these on your own.

- `mise.toml` pins Node and pnpm. Run `mise install` once; CI uses `jdx/mise-action` with the same file. `package.json` repeats the pin in `packageManager` and `engines` for Vercel.
- pnpm only. On Windows, call scripts as `pnpm run <script>` when the name clashes with a system command (`format` does).
- `pnpm-workspace.yaml` lists which dependency build scripts may run (`allowBuilds`). Only lefthook needs its postinstall; the rest have always run blocked in this project.
- Formatting and linting: Prettier (`.prettierrc`) and ESLint flat config (`eslint.config.mjs`): `eslint-config-next`, `eslint-plugin-perfectionist` for import, object and type ordering, and `eslint-config-prettier` last. Line endings are LF everywhere (`.gitattributes`, `.editorconfig`).
- Git hooks via lefthook (`lefthook.yml`): pre-commit formats and lints staged files and type-checks the project; pre-push runs the unit tests. Skip once with `LEFTHOOK=0 git commit ...`, never on shared branches.
- CI: `.github/workflows/ci.yml` runs format check, lint, `tsc`, unit tests and the integration suite (Postgres in Docker) on PRs and pushes to `develop` and `main`.
- Mechanical commits (mass formatting and sorting) are listed in `.git-blame-ignore-revs`. Enable locally with `git config blame.ignoreRevsFile .git-blame-ignore-revs`.

### Commands

| Command                  | What it does                                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`               | Dev server with Turbopack                                                                                            |
| `pnpm lint`              | ESLint                                                                                                               |
| `pnpm run format`        | Prettier, write                                                                                                      |
| `pnpm format:check`      | Prettier, check only (CI)                                                                                            |
| `pnpm exec tsc --noEmit` | Type-check                                                                                                           |
| `pnpm test:u`            | Unit tests (`__tests__/unit`)                                                                                        |
| `pnpm test:i`            | Integration tests against Docker Postgres (`__tests__/integration`)                                                  |
| `pnpm docker:up`         | Start the dev (`5432/advientea`) and test (`5433/tests`) Postgres; ports movable, see below                          |
| `pnpm db:restore <file>` | Restore a `pg_dump` custom-format file into the Docker dev database                                                  |
| `pnpm db:seed`           | Synthetic seed into the `DATABASE_URL` database (dev only)                                                           |
| `pnpm cloudinary:clone`  | Copy the referenced images into this environment's Cloudinary folder and repoint the rows; dry run without `--apply` |

## Environments and data safety

These rules exist because the app has production users and a shared Cloudinary account. Read them before running anything.

- **Never touch the production database.** `.env` holds the local dev database (`localhost:5432`, the `db` service in `docker-compose.yml`, data kept in a named volume). The production connection string must never be used from a developer machine.
- **Previews refuse the production database.** `src/lib/database-guard.ts` runs from `prisma.config.ts` (every Prisma CLI call, install included) and from `src/lib/prisma.ts`: when `VERCEL_ENV` is `preview`, the database host must differ from `PRODUCTION_DB_HOST` (a public Vercel variable, hostname only) or the build fails. Neon normally injects a branch database per preview; this guard covers the case where it does not and the fallback `DATABASE_URL` would be production. Migrations use `DATABASE_URL_UNPOOLED` when present.
- **Ports are defaults, not fixed.** `PORT` (next dev), `DB_PORT` and `DB_TEST_PORT` move them; a developer sets them in a gitignored `mise.local.toml`. `docker-compose.yml`, `.env.test` and `.env.example` read them as `${VAR:-default}`, which both `dotenv-cli` and `@next/env` expand. Never hardcode a host port.
- **Tests use the Docker Postgres only.** `.env.test` (committed, no secrets) points to `localhost:5433/tests` (the `db-test` service, no persistent volume); `.env.test.local` (gitignored) may override it. The integration suite starts that service on its own, resets and reseeds the database on every test, and never touches the dev `db` service.
- **The synthetic seed is for empty development databases.** `pnpm db:seed` runs `prisma/seed.ts`, which seeds the data in `prisma/seed-data.ts`: five sign-in accounts that share the committed `SEED_PASSWORD`, five participants on days 1 to 5 (four of the accounts and a guest), two teas. It fails closed: only `localhost` is accepted unless `SEED_ALLOW_REMOTE=1` is set on purpose for a disposable Neon branch, and production (`VERCEL_ENV`, `NODE_ENV` or `PRODUCTION_DB_HOST`) is always refused. It is not idempotent, and Prisma 7 no longer seeds after `migrate reset`, so run it by hand afterwards. The integration tests reuse it without accounts.
- **Production is migrated by hand, never by the build.** `pnpm build` starts with `scripts/vercel-migrate.mjs`: in Vercel previews it applies pending migrations to the preview's Neon branch; in production it only checks and fails the build while migrations are pending; anywhere else it skips. To migrate production, run the "Migrate production" workflow in GitHub Actions from the branch that holds the migrations (normally `develop`, before the release PR): first without `apply` to see the status, then with it. The `production-database` GitHub environment requires an approval and holds the only copy of the direct production URL. The ingredient catalogue is a data migration (`20261028120000_seed_tea_ingredients`), so the production build only reads; adding an ingredient means a new data migration. `prisma migrate ...` and `pnpm db:reset` act on whatever `DATABASE_URL` resolves to through `prisma.config.ts` (that is `.env`, never `.env.test`), so run them only when that is your local dev database or the Docker test database (`pnpm dotenv -e .env.test.local -e .env.test -- prisma migrate reset`).
- **Cloudinary is one shared account for every environment, split by folder.** `assetRoot()` in `src/lib/cloudinary.ts` picks the root from `VERCEL_ENV`: `advientea` in production, `advientea-staging` for every Vercel preview (`develop` included), `advientea-local` elsewhere; inside it, `avatars/` and `<edition year>/teaDay/`. `deleteAsset` refuses any public id outside the environment's root and the shared default avatar, so a database copied from production (staging, a restored dump) can never delete a production asset. To make such a copy fully its own, `pnpm cloudinary:clone --apply` copies every referenced asset into the environment's root and repoints the rows: run it after `pnpm db:restore`, and whenever staging's data is refreshed from production, with the staging connection string typed in, never stored: on Neon's free plan every branch keeps the production role's password, so that string opens production with another host (`read -s "STAGING_URL?…"; VERCEL_ENV=preview DATABASE_URL="$STAGING_URL" pnpm cloudinary:clone --apply; unset STAGING_URL`). `PRODUCTION_DB_HOST` in `.env` must be the hostname of `main`, or the production guards of the seed and this script compare against the wrong database.
- **Staging data is a copy of production.** The `preview/develop` Neon branch is copy-on-write: writes stay in staging, but it contains real user data and sits behind Vercel SSO. Use throwaway accounts there.
- **Uptime monitors point to `/api/health`, never to a page or a route that queries the database.** Neon suspends its compute after 5 minutes without queries, and every query wakes it. `GET /api/health` (liveness) never touches the database or any other service, so frequent checks cost nothing; `GET /api/health/db` (readiness) runs `SELECT 1` with a 5-second limit and answers `200` or `503`, and since each call keeps the compute awake for about 5 minutes, check it at most hourly. Both are uncached and skip the proxy (`src/proxy.ts` excludes them from its matcher), so a check is one function invocation.
- Secrets live in Vercel as Sensitive variables. Never print, log or commit them.

## Architecture

- `src/app/<feature>/` holds routes; auth pages are flat (`sign-in`, `sign-up`, `reset-password`).
- `src/app/actions/*` are Server Actions. **They are public POST endpoints**: every exported action starts with `requireSession()` or `requireRole(...)` from `src/lib/dal/dal-auth.ts` (exceptions: `signup`, `signin`, `signout`, and `saveGuestTeaAction`, which a guest without an account calls on purpose and which reads the guest's token only from its cookie). `__tests__/unit/serverAction/actionsAuthSweep.test.ts` enforces this for every action module; add new actions there.
- `src/proxy.ts` denies by default: without a session cookie (better-auth's `getSessionCookie`, presence only) every path redirects to `/sign-in` except the public list in `isPublicPath`: `/` exactly, and `/sign-in`, `/sign-up`, `/reset-password`, `/teaDay`, `/timer` and `/invitado` with everything below them. The matcher skips `api/auth`, `_next/static`, `_next/image`, `favicon.ico`, Sentry's tunnel `/monitoring` (anonymous browsers report errors there) and any path with a file extension. The proxy checks no roles: every page checks the session and the role it needs on the server itself, and every Server Action its own guard.
- better-auth is used only through `auth.api` from the server. Its HTTP handler serves only `/ok`, `/error` and the reset-password link (`disabledPaths` in `src/lib/auth.ts`); sign-in, sign-up and the password change in `updateUserProfile` go through Server Actions guarded by `assertWithinRateLimit` (`src/lib/services/rate-limit-service.ts`, counts in the `RateLimit` table).
- `src/lib/dal/` is the data access layer and where Prisma queries belong. `src/lib/services/` holds business logic (scoring, rankings, users) and reads only through the DAL. `src/lib/auth.ts` hands the client to better-auth's Prisma adapter. `src/lib/schemas/` holds the Zod 4 schemas shared by forms and actions. `src/lib/errors.ts` defines `UnauthenticatedError`, `ForbiddenError`, `ConflictError` (a request that clashes with the current state, shown to the user as is) and `RateLimitError` (too many attempts, also shown as is).
- DAL types are named after what they load, with no shorthand words. `include` payloads are `<Model>With<Relations>`: model and relation names spelled as in `schema.prisma`, nested relations concatenated (`TeaStoryImages` is `tea.story.images`), siblings joined with `And`, in the order of the include object. `select` projections take a domain noun (`Assignee`) or `<Model>For<Purpose>` (`DayForGuessing`), always singular. Input types end in `Input` or are a concrete noun (`DayYear`, `StoryImageSlot`), never an alias over a Prisma `Unchecked` input. A shape returned by several functions is declared at the top of its file; one returned by a single function sits right above it. A shape shared across files is a `satisfies Prisma.<Model>Include` constant in `src/lib/dal/includes.ts`, which imports nothing but `Prisma`, and the types derive from it.
- Roles (`Role` enum): `ADMIN`, `EXECUTEAVE` (calendar manager) and `USER`. Only `ADMIN` changes roles and deletes days, and only days nobody holds. A day row appears only when someone is placed on it. `ADMIN` and `EXECUTEAVE` see `/users`, emails included. `ADMIN` and `EXECUTEAVE` manage an edition on `/editions/[year]`: they enrol and remove participants and give, swap or take away their days. A day that has opened or has guesses is locked, whatever the edition status: nobody can be placed on it, and its holder cannot be moved, swapped or removed. An `ADMIN` can still delete a locked day nobody holds, together with its guesses. `ADMIN` edits any tea, archived editions included, `EXECUTEAVE` any tea of an edition that is not archived, `USER` only the tea of their own `Participation` there, and only until their day is played (it has opened or has guesses, the same notion as a locked day); a `USER` whose tea is still missing can upload it even after their day is played (`canEditTea` in `src/lib/advientea-rules.ts`, enforced atomically by `saveParticipationTea`).
- Mutation actions called from client components return `ActionResponse { success, message }` with Spanish messages; form actions used with `useActionState` return the extended `*ActionResponse` shapes from `src/lib/types.ts`, which add `errors` and `inputs` so the form can show field errors and keep what the user typed (a form whose fields are controlled in React state, like `ProfileForm`, needs no `inputs`). Client components show the message with `showActionToast` (`src/lib/action-toast.ts`), which goes to the single sonner `<Toaster />` in the root layout, so a toast survives the component that triggered it.
- A tea is created and edited from the app only through `saveTeaForParticipation` in `src/lib/services/participation-tea-service.ts`, always through its participation: it checks `canEditTea`, uploads the new images, and calls `saveParticipationTea` in `src/lib/dal/dal-participation-tea.ts`, which locks the participation row and writes the tea, its story and its images in one transaction (refusing a `USER` who changes a tea whose day is played, and anyone but an `ADMIN` on an archived edition), then deletes the removed assets after commit. A participant saves their tea on `/my-tea` (`saveMyTeaAction`, the participation comes from the session); managers edit any tea on `/edit-tea-info/[teaId]` (`editTeaInfoAction`). Both use the `TeaInfoForm` component. A guest (a participation with `guestName` and no account) saves theirs on `/invitado` (`saveGuestTeaAction`) through the secret link a manager copies on `/editions/[year]`: `/invitado/[token]` trades the token for the `advientea-guest` cookie (httpOnly, path `/invitado`) and redirects, and the participation comes from that cookie, held to the same rules as a `USER`. `guestToken` reaches no client component but the managers' link buttons and the participant actions menu (`ParticipantActionsMenu`); «Nuevo enlace» (`regenerateGuestLinkAction`) replaces it. The old public form is gone and `/add-tea-info` redirects to `/my-tea`.
- Editing a story's images goes through `replaceStoryImages(storyTeaId, slots)` in `src/lib/dal/dal-story-image.ts` (`replaceStoryImagesInTransaction` inside a transaction the caller holds): one transaction, ids scoped to the story, removed assets returned for deletion after commit.
- Day visibility and the reveal schedule live in `src/lib/advientea-rules.ts`; guessing rules in `src/lib/services/tea-guess-service.ts`; scoring in `src/lib/tea-guess-scoring.ts`.
- `src/generated/prisma/` is generated by `prisma generate` on install; never edit it. Schema migrations in `prisma/migrations/` are generated by `prisma migrate dev`; data migrations are created with `prisma migrate dev --create-only` and written by hand. Never edit a migration once it has been applied anywhere.

## Conventions

- Code, comments and docs in English; UI copy in Spanish. Comment only the non-obvious why, never the what.
- Server Components by default, `"use client"` only where there is interactivity. Forms use Server Actions with `useActionState`.
- Commits: a single subject line, `<type>: <description>`, at most 72 characters, `(#issue)` when the work is tracked. No body and no trailers (no `Co-Authored-By`). Types: `feat`, `fix`, `test`, `refactor`, `chore`, `docs`, `style`, `ci`. Keep mechanical changes (formatting, sorting, renames) in their own commits.
- Branches: `main` is production, `develop` is staging. Work on short-lived branches and open PRs to `develop`; `develop` goes to `main` by PR when staging has been checked.
- Tests first for logic: unit tests for scoring, rules and services with mocked DAL; integration tests for DAL functions and anything that depends on database constraints.
- Before relying on a library behaviour, check the official documentation for the installed version. Several past assumptions about Next.js, better-auth and Prisma turned out to be wrong.

## Working here as an agent

- Keep diffs focused. Formatting is handled by the hooks; do not reformat untouched code or rewrite existing comments.
- Never run destructive commands (`db:reset`, migrations, data deletion, Cloudinary deletions) outside the Docker test database without an explicit instruction, and never against production.
- Vercel, Neon and GitHub operations are read-only unless the task says otherwise.
- Do not commit, push or open pull requests. Leave the changes staged and, if useful, suggest a subject line; the maintainer commits.
- When a check cannot be run, say so instead of assuming it passed.
- Tests and code are written blind to each other. Whoever orchestrates the work writes the specification (signature, behaviour, error cases) and hands it to two separate subagents: one writes the tests without opening the implementation, the other writes the implementation without opening `__tests__/`. The orchestrator runs the suite and reports failures to the code writer as behaviour, never as test code. An ambiguity is fixed in the specification and both are briefed again; neither side looks at the other.

## References

- `README.md`: setup and getting started.
- `.github/copilot-instructions.md` and `.github/instructions/daisyui.instructions.md`: styling and daisyUI conventions.
- GitHub Project #17 tracks the work: https://github.com/users/CarlosCanet/projects/17

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
