# Advienté - Tea Advent Calendar 🍵

![Project Type](https://img.shields.io/badge/project_type-field_tested-10b981) ![GitHub deployments](https://img.shields.io/github/deployments/CarlosCanet/advientea/production?logo=vercel&label=vercel) ![Tech Stack](https://img.shields.io/badge/stack-Next.js_16_%7C_Tailwind_v4-000000?logo=next.js&logoColor=white) ![License](https://img.shields.io/badge/license-MIT-blue)

A gamified advent calendar web application for tea lovers, built with Next.js 16, featuring daily challenges, user authentication, and a ranking system. This app is designed for the community participating in this special event.

[![Try the App](https://img.shields.io/badge/Try%20the%20App-Advienté-green?style=for-the-badge)](https://adviente.vercel.app) [![Report Issue](https://img.shields.io/badge/Report-Issue-red?style=for-the-badge)](https://github.com/CarlosCanet/advientea/issues)

## 🎯 Project Overview

Each accepted participant is responsible for curating their assigned day, updating tea information, and setting the daily atmosphere. A logistical coordinator (affectionately known as the **Execu-TEA-ve**) assigns days and manages the distribution of physical tea packs to all participants beforehand.

On the designated days (typically early December), the cycle unfolds as follows:

- **Morning**: Essential brewing instructions and initial mood setting.
- **Noon & Afternoon**: Enhanced atmosphere (music, photos, stories) is revealed.
- **Evening**: The tea's identity and purchase details are finally unveiled.

Participants can also play **Adivina*Té*** (Guess the Tea). Registered users earn points by guessing any or all of the following: tea name, ingredients, type, and/or the contributor. You can guess just one field or all of them. Points for each correct guess are calculated immediately and stored, and revealed at the same time as tea name but if you only guess the contributor the points remain hidden until the final revelation day.

### ✨ Features

- 🔐 **Secure Authentication**: User registration, login, and password recovery with BetterAuth
- 📅 **Interactive Calendar**: Grid-based advent calendar with daily tea reveals
- 🎮 **Gamification**: Guess tea info daily and earn points based on accuracy and timing
- 🏆 **Ranking System**: Daily and overall leaderboards with highlighted top 3 users
- 📖 **Story Content**: Progressive narrative reveals with optional YouTube media
- 🖼️ **Image Management**: Cloudinary integration for avatars and tea day images
- 👥 **User Roles**: Admin (full system access), Execu-TEA-ve (curate all teas and stories), and User (assigned to one specific day)
- ✅ **Test-Driven Development**: Vitest + React Testing Library

### 🗄️ Database Schema

- **User**: Authentication, profile, assigned day
- **Day**: Tea information (name, infusion time, properties)
- **TeaIngredient**: Ingredients associated with a Tea
- **StoryTea**: Narrative content with progressive reveals
- **TeaGuess**: User guesses with calculated points
- **StoryImage**: Multiple images per tea day story
- **Badge** _(Future)_: Achievement definitions
- **UserBadge** _(Future)_: User-badge assignments

### ↕️ Key Workflows

#### Daily Reveal Cycle (19:00 UTC)

- Tea name, ingredients, and type are revealed
- If a user only guesses the contributor, points remain hidden until final day
- Daily ranking is updated
- Contributor identity remains hidden until final day
- Overall ranking is shown after final day

#### Tea Guessing Game

1. **What you can guess** (any combination):
   - Tea name
   - Ingredients
   - Tea type
   - Contributor (who proposed this tea)

2. **Scoring**:
   - Submit guesses anytime before reveal time
   - Points calculated immediately using string similarity algorithm
   - Only your **last guess** for each field counts

## 🛠️ Tech Stack & Decisions

This project uses cutting-edge technologies to explore modern web development patterns and evaluate their production-readiness:

![Next JS](https://img.shields.io/badge/Next-black?style=for-the-badge&logo=next.js&logoColor=white) ![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB) ![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white) ![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwind-css&logoColor=white) ![daisyUI](https://img.shields.io/badge/daisyUI-FFC63A?style=for-the-badge&logo=daisyui&logoColor=black) ![Prisma](https://img.shields.io/badge/Prisma-3982CE?style=for-the-badge&logo=Prisma&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white) ![BetterAuth](https://img.shields.io/badge/BetterAuth-FFFFFF?style=for-the-badge&logo=betterauth&logoColor=black) ![Resend](https://img.shields.io/badge/resend-000000?style=for-the-badge&logo=resend&logoColor=white) ![Cloudinary](https://img.shields.io/badge/cloudinary-3448C5?style=for-the-badge&logo=cloudinary&logoColor=white) ![Vitest](https://img.shields.io/badge/Vitest-729B1B?style=for-the-badge&logo=vitest&logoColor=white)

### Core Framework Choices

**Next.js 16** (App Router)

- Native server actions for type-safe mutations without API routes
- Async dynamic params (`await params`) for cleaner route handling
- Turbopack stability for faster dev/build cycles

**Tailwind CSS v4 + daisyUI 5**

- New `@import` and `@plugin` syntax for simplified configuration
- Inline theme definitions for better maintainability
- Component-first approach with daisyUI reducing custom CSS by ~60%

**BetterAuth** over NextAuth

- Type-safe auth with zero config boilerplate
- Built-in Prisma adapter with proper TypeScript inference
- Simpler session management for this use case (no OAuth complexity needed)

**Vitest** over Jest

- Resolved Jest compatibility issues with Prisma in integration tests (ESM/CommonJS mismatch)
- Native ESM support eliminates transform configuration overhead
- Faster test execution in watch mode
- Better TypeScript integration out-of-the-box

### Trade-offs Accepted

- **Benefits**: Modern DX, performance improvements, cleaner codebase
- **Risks**: Limited community resources, potential breaking changes
- **Mitigation**: Comprehensive test coverage (TDD), detailed documentation, MCP integration for AI-assisted documentation

### Learning Outcomes

- Mastered Next.js 16 async patterns and Server Component best practices
- Evaluated Tailwind v4 migration path (worth it for new projects)
- Proved BetterAuth viability for production auth flows
- Developed workflows for managing bleeding-edge dependencies safely

## 🏗️ Architecture & Design Principles

The code adheres to high-quality software engineering standards to ensure maintainability, scalability, and code health:

- **SOLID Principles**: Ensuring modular and testable component architecture.
- **KISS & DRY**: Keeping logic simple and avoiding duplication, especially in server actions and services.
- **Clean Code**: Meaningful naming conventions, small functions, and self-documenting code.
- **TDD (Test-Driven Development)**: Writing tests before implementation to guide design and ensure reliability.
- **Mobile-First**: Designing UI/UX priorities for mobile devices using Tailwind's responsive utilities.

## 🤖 AI-Assisted Development

This project leverages modern AI tools to enhance productivity and code quality:

- **Agent guidance**: `AGENTS.md` documents the toolchain, environments, data-safety rules and conventions that humans and coding agents follow in this repository.
- **MCP (Model Context Protocol)**: Integration with external tools (GitHub, Sentry, Documentation) to provide rich context to the AI assistant.
- **GitHub Copilot**: Used for code generation, refactoring, and following the strict guidelines defined in `.github/copilot-instructions.md`.

---

## 🚀 Getting Started

### Prerequisites

- Node.js 18.17 or later
- pnpm (recommended) or npm/yarn/bun

### Installation

1. Clone the repository

```bash
git clone https://github.com/CarlosCanet/advientea.git
cd advientea
```

2. Set up environment variables (before installing: the install step generates the Prisma client and needs `DATABASE_URL`)

```bash
cp .env.example .env
```

Edit `.env` and add your credentials. The default `DATABASE_URL` points to the Postgres that Docker runs for you in the next steps.

3. Install dependencies (installs the pinned toolchain first, see `mise.toml`)

```bash
mise install
pnpm install
```

4. Set up the database (needs Docker running)

```bash
pnpm docker:up                   # dev database on localhost:5432, test database on localhost:5433, Mailpit on localhost:8025 (see below to change them)
pnpm exec prisma migrate deploy  # create the schema in the dev database
pnpm db:seed                     # optional: synthetic data and sign-in accounts
```

The dev database keeps its data in a Docker volume; `pnpm docker:down` stops the containers without losing it. Every email the app sends locally lands in Mailpit (open http://localhost:8025, or your `MAILPIT_PORT`), never in a real inbox: Resend is only used on Vercel. To load a `pg_dump` custom-format file instead of the seed, run `pnpm db:restore <file>` (it recreates the database first), then `pnpm cloudinary:clone --apply` so the restored rows get local copies of their images instead of pointing at production's.

If you ran the integration tests before the dev database moved to Docker, remove the old test container once, or it keeps port 5433: `docker rm -f integration-tests`.

5. Run the development server

```bash
# Using pnpm
pnpm dev

# Or using npm
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

#### Other projects on the same ports

If another project already uses 3000, 5432, 5433 or 8025 on your machine, move this one with a `mise.local.toml` in the repository root (gitignored, so it only affects your machine):

```toml
[env]
PORT = "3100"         # next dev
DB_PORT = "5442"      # dev database
DB_TEST_PORT = "5443" # test database
MAILPIT_PORT = "8035" # Mailpit (web UI and send API)
```

mise exports these variables when you enter the folder. `docker-compose.yml`, `.env.test` and the `.env.example` URLs read them with the usual port as default, so nothing changes for anyone who does not set them. If your `.env` predates this, write its `DATABASE_URL` and `BETTER_AUTH_URL` ports as in `.env.example`. Containers created on the old ports keep them until you recreate them: `pnpm docker:down && pnpm docker:up`. Start and stop the databases with `pnpm docker:up` and `pnpm docker:down` rather than a bare `docker compose`: mise passes its variables to the `pnpm` it manages even outside an activated shell (an editor, a script), while `docker` run there would recreate the containers on the default ports.

### Scripts

```bash
npm run dev       # Start development server with Turbopack
npm run build     # Build for production
npm run start     # Start production server
npm run lint      # Run ESLint
npm run test      # Run tests with Vitest
pnpm test:i       # Integration tests (starts the test database in Docker)
pnpm docker:up    # Start the dev and test databases and Mailpit
pnpm docker:down  # Stop them (data is kept)
npx prisma studio # Open Prisma Studio (DB GUI)
```

## 📃 Documentation

### Technical Documentation

- **[AGENTS.md](./AGENTS.md)** - Toolchain, environments, data-safety rules and conventions for humans and coding agents
- **[copilot-instructions.md](./.github/copilot-instructions.md)** - Coding standards and patterns
- **[daisyUI Instructions](./.github/instructions/daisyui.instructions.md)** - UI component guidelines
