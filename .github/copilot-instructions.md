---
description: "Adviente - Next.js 16 + Tailwind CSS v4 + shadcn/ui development standards"
applyTo: "**/*.tsx, **/*.ts, **/*.jsx, **/*.js, **/*.css"
---

# Copilot Instructions for Adviente

[AGENTS.md](../AGENTS.md) is the source of truth for the toolchain, environments, data-safety rules, architecture and conventions. This file summarises what matters while writing code and adds the styling conventions; where the two disagree, AGENTS.md wins.

## Project Architecture

This is a Next.js 16 project using the App Router pattern with TypeScript, featuring a modern CSS stack with Tailwind CSS v4 and shadcn/ui (Base UI) components.

**Project Type:** Advent Tea Calendar with gamification, user authentication, and daily challenges. Each edition has one day per participant from 1 December, so the calendar length varies: never assume 25 days.

**Key Stack:**

- Next.js 16 with App Router (`src/app/` structure)
- React 19 with TypeScript 5
- Tailwind CSS v4 + shadcn/ui (Base UI)
- Turbopack for development and builds
- Figtree and Griffy from `next/font/google` (self-hosted)
- Prisma 7 with `@prisma/adapter-pg` on PostgreSQL (Docker locally, Neon on Vercel)
- BetterAuth for authentication
- Resend for email delivery on Vercel, Mailpit locally
- Cloudinary for image management
- Zod 4 for validation
- fastest-levenshtein for string similarity scoring
- sonner for toasts, react-icons for icons
- Sentry for error reporting
- Vitest for TDD

**Critical Next.js 16 Changes:**

- ⚠️ Dynamic route params are now async: `const { id } = await params`
- ⚠️ Middleware is now the proxy: `src/proxy.ts`
- ✅ Server Actions are stable and recommended for forms
- ✅ Turbopack is production-ready
- Read the guides in `node_modules/next/dist/docs/` before relying on an API

## Development Workflows

### Build & Dev Commands

pnpm only (versions pinned in `mise.toml`):

```bash
pnpm dev                # next dev --turbopack
pnpm build              # scripts/vercel-migrate.mjs, then next build --turbopack
pnpm start              # Production server
pnpm lint               # ESLint (flat config)
pnpm exec tsc --noEmit  # Type-check
pnpm test:u             # Unit tests with Vitest
pnpm test:i             # Integration tests against Docker Postgres
```

The full command list is in AGENTS.md.

## CSS & Styling Conventions

The UI is built with **shadcn/ui** (Base UI primitives, `base-maia` style, lucide icons). **Use shadcn components and Tailwind utilities only.**

### Components

- shadcn components live in `src/components/ui/` (lowercase files, added with `pnpm dlx shadcn@latest add <name>`; you own the code after that). App components do not go there: they live in domain folders under `src/components/` (step P1.1 moves the existing ones).
- Links styled as buttons stay real links: `<Link className={buttonVariants({ variant, size })} href="…">`; to add or override classes, wrap it in `cn(buttonVariants({ variant, size }), "…")` (cva concatenates, `cn` resolves the conflicts). Never `<Button render={<Link />} nativeButton={false}>`: Base UI then puts `role="button"` on the `<a>`. Menu items that navigate are `<DropdownMenuLinkItem closeOnClick render={<Link href="…" />}>` (Base UI `Menu.LinkItem`): an `<a>` with the menu item role, so the browser treats it as a link, and `closeOnClick` because a link item leaves the menu open by default. Base UI uses `render`, not Radix's `asChild`.
- Base UI form controls (`Select`, `Checkbox`, `Switch`) submit through a hidden input when given `name`; keep the field names Server Actions read. `required` blocks the submit but marks nothing: set `aria-invalid` and show a `FieldError` yourself.
- Every control has a visible label or an `aria-label`; icon buttons always have `aria-label`.
- `Alert` keeps the registry's `role="alert"`, which screen readers announce as soon as it renders: an alert that is part of the page passes `role={undefined}`; only one that appears after something the user did keeps the role. Warnings use its `warning` variant (honey), not a raw yellow.
- Cancel, back and close actions are `variant="outline"`, never filled and never red; `destructive` is only for the action that deletes or removes.
- Touch targets: shadcn sizes carry `pointer-coarse:h-11` / `pointer-coarse:size-11` (44 px on touch). Keep them when adding or editing components.
- `--input` is grass 12, the field border colour: use it as `border-input`, never as a tint (`bg-input/30` from the registry turns a field dark green; use `bg-transparent` or `bg-popover`).
- Focus: `focus-visible:focus-ring`, a 2 px outline set 2 px apart in `--focus` (grass 12; `brand-foreground` inside `bg-brand` surfaces, set in `globals.css`). Never a translucent halo: it fails 3:1 on these greens.

### Colour and type

- Tokens are CSS variables in `globals.css`, from Radix Colors `grass` and `amber`: `background` (`#9fd7a2`, under the leaf illustration), `card` (grass 5), `foreground` (grass 12), `brand` (`#6ba16f`, a fill for the navbar and headers) with `brand-foreground` (`#112416`, dark text on it at any size, 5.4:1), `primary` ("té verde" `#55724e`, buttons and green icons on light surfaces), `honey` (amber 6: "today", the running brew countdown, and the main action on a dark surface), `destructive`. Use the utilities (`bg-card`, `text-foreground`, `bg-brand`, `bg-honey`…), never raw colours.
- `brand` and `primary` are fills, not text colours: on a card `brand` is 2.3:1 and `primary` 4.1:1. Text and links on cards use `text-foreground`; links are underlined. Green icons and strokes on light surfaces use `primary` (3:1 or more), never `brand`.
- Form controls, tables, lists and badges go on light surfaces (`bg-card`, `bg-popover`). A `bg-brand` surface is dark on green: its text and icons are `text-brand-foreground` at any size (white would be 3.0:1), hover veils are light (`bg-white/25`), the focus outline is `brand-foreground`, and its main action is honey. On it, placeholders, muted text and `bg-primary` fills are unreadable or invisible. In the navbar the current section is a `bg-card` pill that slides between sections (a shared motion `layoutId`).
- Light only: there is no dark mode.
- The email templates copy these colours as hex in `src/lib/email-templates/theme.ts`: change both together.
- Fonts: Figtree for everything (`font-sans`, the default); Griffy (`font-display`) only for the wordmark, page titles, day numbers, the "…Té" puns in headings and the home welcome text.

## File Structure Patterns

```
src/app/
├── layout.tsx        # Root layout: fonts, Navbar, sonner <Toaster />
├── page.tsx          # Home page component
├── globals.css       # Global styles with Tailwind v4 and the shadcn tokens
├── actions/          # Server Actions
└── <feature>/        # Routes
src/components/       # Shared components (ui/ for the small ones)
src/lib/              # Rules, services, DAL, schemas, auth, email
src/proxy.ts          # Deny-by-default session check
```

**Layout Requirements:**

- The root layout puts the font variables on `<html>`: `${figtree.variable} ${griffy.variable}`
- Root layout handles global font loading and CSS imports

## Development Standards & Architecture

### App Router Architecture

- Use Server Components by default (add "use client" only when necessary)
- Group routes by feature/domain in `src/app/` structure
- Implement proper error boundaries with `error.tsx` files
- Leverage static optimization where possible
- Use `loading.tsx` for loading states

### TypeScript Best Practices

- Strict mode enabled with Next.js TypeScript config
- Define clear interfaces and types for props and data
- Use `Metadata` type for page metadata exports
- Component props use `Readonly<{}>` pattern for children
- Implement proper error handling with type guards
- Validate external data with the Zod 4 schemas in `src/lib/schemas/`
- DAL types follow the naming rules in AGENTS.md

### State Management Patterns

- React Server Components for server state and data fetching
- React hooks (useState, useReducer) for client-side state
- Implement proper loading and error states
- Use optimistic updates where appropriate
- Keep state as close to components that need it as possible

### Testing

- The project uses Vitest with two projects: `unit` (`__tests__/unit`, DAL mocked) and `integration` (`__tests__/integration`, Postgres in Docker).
- Run them with `pnpm test:u` and `pnpm test:i`.
- Write tests first for scoring, rules, services and DAL functions.
- Tests and code are written blind to each other (see AGENTS.md).

### Data Fetching & Performance

- Server Components read data through the DAL (`@/lib/dal`), never with Prisma directly
- Use React Suspense for loading states with fallback UI
- Implement proper error handling and retry logic
- Image optimization with `next/image` component is standard; Cloudinary images render with `CldImage` from `next-cloudinary`
- Font optimization handled in `layout.tsx` with variable CSS approach
- Route prefetching for better navigation performance
- Database queries should use indexes for performance (see schema)

### Database & Prisma Patterns

- Prisma Client generated to `src/generated/prisma/` on install (never edit it)
- Import models and enums from `@/generated/prisma/client` and `@/generated/prisma/enums`
- Prisma queries live only in `src/lib/dal/`; services in `src/lib/services/` read through the DAL
- All database operations should handle errors gracefully
- Use transactions for multi-step operations
- Respect cascade delete/update relations defined in schema
- Main models: `Edition` (one per year: `PREPARING`, `ACTIVE` or `ARCHIVED`), `Day`, `Participation` (mapped to the table `DayAssignment`: a `User` or a guest enrolled in an edition, holding at most one day), `Tea` (belongs to its participation), `StoryTea`, `StoryImage`, `TeaIngredient`, `TeaGuess`, `User`, `RateLimit`

### Authentication & Authorization

- BetterAuth handles accounts, sessions and password hashing, used only through `auth.api` from the server
- Sign-up with email verification (`/check-email`), sign-in by email and password, password reset by email (`/reset-password`); all rate limited
- User roles (`Role` enum): `ADMIN` (everything), `EXECUTEAVE` (calendar manager) and `USER`
- `src/proxy.ts` only checks that a session cookie exists; every page checks the session and role it needs, and every Server Action starts with `requireSession()` or `requireRole(...)`
- Who may edit a tea is decided by `canEditTea` in `src/lib/advientea-rules.ts`
- Password reset and verification emails are sent with `sendEmail` in `src/lib/email.ts`

### Gamification & Business Logic

- Tea guessing: users submit guesses, points calculated immediately and shown in the daily ranking from 20:00 (Madrid time)
- Scoring in `src/lib/tea-guess-scoring.ts` (Levenshtein distance using fastest-levenshtein); guessing rules in `src/lib/services/tea-guess-service.ts`
- Points stored in `TeaGuess` model, only last guess per user/day counts
- Daily ranking per day, overall ranking cumulative over the edition and shown from 20:00 on its last day
- Reveal schedule in `src/lib/advientea-rules.ts` (`REVEAL_HOURS`, Madrid time); every rule reads the clock through `getNow()` in `src/lib/advientea-time.ts`

### Form Handling

- Server Actions for all form submissions, used with `useActionState`
- Validation with the shared Zod schemas; the action returns an `*ActionResponse` (`src/lib/types.ts`) with field errors and the inputs, so the form keeps what the user typed
- Messages shown with `showActionToast` (`src/lib/action-toast.ts`)
- User-facing text in Spanish

### Image Management

- Cloudinary for all image uploads (avatars, tea day images), uploaded from the server with `uploadImage` in `src/lib/cloudinary.ts`
- Store the Cloudinary `publicId` in the database; it is also used to delete the asset
- One folder per environment (`assetRoot()`); `deleteAsset` refuses assets outside the environment's folder
- Multiple images per StoryTea supported via the `StoryImage` model
- Image size limits in `src/lib/tea-image-limits.ts`

### Security Considerations

- Input validation and sanitization for user data
- Server Actions are public POST endpoints: guard every one (see AGENTS.md)
- Rate limiting for auth flows with `assertWithinRateLimit` (`src/lib/services/rate-limit-service.ts`)
- Every password goes through `toNormalizedPassword` (`src/lib/password.ts`)
- Validate user permissions before allowing tea edits (users can only edit their own tea, until their day is played)
- Manager pages check the role on the server: `ADMIN` or `EXECUTEAVE`
- Secret tokens in URLs (guest link, reset and verification links) are scrubbed from Sentry and need `Referrer-Policy: no-referrer`
- Email tokens for password reset and verification expire after one hour

### CSS & Styling Standards

- Mobile-first responsive design with Tailwind breakpoints
- Use responsive prefixes: `sm:`, `md:`, `lg:`
- Grid/flex layouts should be responsive: `flex-col sm:flex-row`
- Maintain semantic HTML structure for accessibility
- Follow container queries best practices

## External Dependencies & Integration

### Key Dependencies

- **shadcn/ui**: Base UI components copied into `src/components/ui/`, styled with Tailwind utilities
- **@tailwindcss/postcss**: Required for Tailwind v4 processing
- **eslint-config-next**: Integrated linting with TypeScript support, plus `eslint-plugin-perfectionist` and Prettier

### Browser Support

- Target: `> 1%` (defined in package.json browserslist)
- Modern browser features available due to the Next.js 16 baseline

## Development Environment Setup

### VSCode Configuration

Project includes `.vscode/settings.json` with:

- CSS lint rules configured for Tailwind v4 at-rules
- Tailwind CSS IntelliSense settings
- ESLint fixes on save

### PostCSS Configuration

Minimal setup in `postcss.config.mjs` using only `@tailwindcss/postcss` plugin for v4 compatibility.

## Implementation Process

1. **Plan component hierarchy** - Define server vs client component boundaries
2. **Define types and interfaces** - Create TypeScript definitions first
3. **Implement server-side logic** - Build Server Components and data fetching
4. **Build client components** - Add interactivity with "use client" components
5. **Add proper error handling** - Implement error boundaries and loading states
6. **Implement responsive styling** - Apply shadcn components with Tailwind utilities
7. **Add loading states** - Use `loading.tsx` files and Suspense boundaries
8. **Optimize performance** - Check bundle size and implement code splitting

## Canonical File Structure Strategy

Instead of maintaining a rigid file tree, follow these architectural patterns:

- **Global Config**: `src/lib/` for shared logic (auth, scoring, rules), `src/lib/dal/` for data access, `src/lib/services/` for business logic, `prisma/` for DB schema and migrations.
- **Routing**: `src/app/[feature-domain]/` pattern (e.g., `teaDay/`, `ranking/`, `editions/`).
- **Auth Pages**: Flat structure `src/app/sign-in`, `src/app/sign-up`, `src/app/reset-password`, `src/app/check-email`.
- **Server Actions**: `src/app/actions/`.
- **API**: `src/app/api/[resource]/route.ts` for endpoints (only better-auth and the health checks). The other route handlers are `/monitoring` (Sentry's tunnel) and `/invitado/[token]` (trades a guest's secret token for its cookie): both carry rules in AGENTS.md (proxy exclusion, token scrubbing, `Referrer-Policy`).
- **Generated Code**: `src/generated/` (do not edit manually).
- **Public Assets**: `/public` for static images/icons.

## Deployment Considerations

- Deployed on Vercel: `main` is production, `develop` is staging, every other branch gets a preview
- Static assets in `/public` directory
- Production builds use Turbopack optimization
- Font optimization handled automatically by Next.js
- Bundle size optimization with proper code splitting
- Production is migrated by hand, never by the build (see AGENTS.md)

## Project-Specific Features & Pages

### Required Pages

#### Authentication Pages

- **Registration (`/sign-up`)**: Secure form with email, username, password validation
- **Login (`/sign-in`)**: Email + password authentication
- **Email Verification (`/check-email`)**: Asks the new user to confirm their email and can resend the link
- **Password Recovery (`/reset-password`)**: Email-based password reset flow

#### User Pages

- **Profile (`/profile`)**:
  - Edit the username
  - Upload avatar image (Cloudinary)
  - Change password

- **Calendar (`/teaDay`)**:
  - List of the days of the active edition that have opened (managers see them all)
  - Tea name and contributor once revealed
  - Click on a day to view its content

- **Tea Day Detail (`/teaDay/[dayId]`)**:
  - Progressive story reveal (storyPart1, storyPart2, storyPart3)
  - Brewing instructions and timer from 07:00, tea name and where to buy it from 20:00 (Madrid time)
  - Guess form (tea name, type, contributor; the ingredients field is disabled for now)
  - YouTube embed (if available)
  - Multiple images from Cloudinary

- **Rankings (`/ranking`, `/ranking/[dayId]`)**:
  - Overall and daily views
  - Highlight top 3 users with avatars
  - Display all users with points
  - Refresh themselves at each reveal time (`RevealRefresh`), like the calendar and tea day pages

- **My Tea (`/my-tea`)**: A participant writes their tea and story until their day is played
- **Guest Tea (`/invitado`)**: A guest without an account writes theirs through a secret link
- **Timer (`/timer`)**: Brewing timer

#### Manager Pages (`ADMIN` and `EXECUTEAVE`)

- **Editions (`/editions`, `/editions/[year]`)**:
  - Create editions, change their status and delete them (`ADMIN` only)
  - Enrol users and guests, give, swap or take away their days
  - Copy or renew a guest's secret link

- **Tea Editing (`/edit-tea-info/[teaId]`)**: Edit any tea and its story

- **User Management (`/users`)**:
  - List users and their emails
  - Manage user roles (`ADMIN` only)

### Core Workflows

#### Guessing Tea Names

1. User visits tea day page
2. Submits guess via Server Action form (multiple attempts allowed)
3. Points calculated immediately using Levenshtein distance algorithm (fastest-levenshtein)
4. Points stored but NOT displayed until 20:00 (Madrid time); a guess of only the contributor stays hidden until the final reveal
5. At 20:00: tea name revealed, guessing the tea closes, daily ranking shown
6. Only last guess per user/day counts for scoring

#### Scoring Algorithm

- Located in `src/lib/tea-guess-scoring.ts`
- Levenshtein distance comparison using `fastest-levenshtein` library on cleaned strings
- Tea name and contributor: `Math.floor((1 - Math.min(1, distance / originalLength)) * 200)`
- Tea type: 200 if it matches, 0 otherwise
- Ingredients: share of the tea's ingredients guessed, times 200 (the form does not offer ingredients for now)
- Time bonus: 200 before 10:00 (Madrid time), falling to 0 at 20:00
- The daily score is the sum of the guessed fields plus the time bonus

#### Badge System _(Future)_

- `Badge` and `UserBadge` are commented out in the schema; nothing awards badges yet

#### Daily Reveal Cycle

- Hours (Madrid time) in `src/lib/advientea-rules.ts`: the day opens at 00:00, brewing instructions and part 1 at 07:00, part 2 at 13:00, part 3 at 18:00, tea at 20:00
- At 20:00 daily:
  - Tea name revealed
  - User points displayed
  - Daily ranking shown
- At 20:00 on the last day of the edition: contributors revealed and overall ranking shown

### Form Requirements

#### Tea Information Form (`TeaInfoForm`)

- Used on `/my-tea`, `/edit-tea-info/[teaId]` and `/invitado`
- Tea fields: teaName, infusionTime, temperature, hasTheine, canReinfuse, reinfuseNumber, moreIndications, addMilk, storeName, urlStore (the form sets neither `teaType` nor the ingredients)
- Story fields: storyPart1, storyPart2, storyPart3, youtubeURL, onlyMusic, images (Cloudinary)
- Saved only through `saveTeaForParticipation` (`src/lib/services/participation-tea-service.ts`)
- `USER` and guests: only their own tea, until their day is played; `EXECUTEAVE`: any tea of an edition that is not archived; `ADMIN`: any tea

### Testing Strategy (TDD)

#### Unit Tests

- Scoring algorithm logic
- Reveal schedule and edit rules
- Services with mocked DAL
- Server Action guards (`actionsAuthSweep.test.ts`)

#### Integration Tests

- Authentication flows (email verification, password reset, closed better-auth paths)
- DAL functions and database constraints
- Ranking service and seed

## Development Workflow

For detailed Git workflow, branching strategy, and GitHub Project tracking, see [AGENTS.md](../AGENTS.md).
