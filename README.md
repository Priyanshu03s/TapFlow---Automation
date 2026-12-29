# TapFlow

Creator commerce, storefronts, and social DM automation platform built with Next.js 15, React 19, Drizzle ORM, and PostgreSQL (Neon / local PGlite).

## Promo Reel

![TapFlow Cinematic Promo Reel](./docs/media/tapflow-promo.gif)

Watch the full HD 1280×720 clip: [`docs/media/tapflow-promo.mp4`](./docs/media/tapflow-promo.mp4)

## Screenshots

| Landing & Interactive Channel Sandbox | Storefront Studio |
| --- | --- |
| ![TapFlow Landing Page](./docs/media/01-landing.png) | ![TapFlow Storefront Studio](./docs/media/04-storefront-studio.png) |

| Omnichannel AutoDM & Shadow Simulator | AI Control Plane & MCP Portal |
| --- | --- |
| ![TapFlow Automations Studio](./docs/media/05-automations-studio.png) | ![TapFlow MCP Portal](./docs/media/03-mcp-portal.png) |

| Lead Magnets & Giveaways | Audience CRM & Promo Engine |
| --- | --- |
| ![TapFlow Lead Magnets](./docs/media/07-lead-magnets.png) | ![TapFlow Audience CRM](./docs/media/08-audience-coupons.png) |

| 1:1 Bookings & Availability | Pricing |
| --- | --- |
| ![TapFlow Bookings Calendar](./docs/media/06-bookings-calendar.png) | ![TapFlow Pricing](./docs/media/02-pricing.png) |

## Features

- **Storefront Studio** — Customizable public creator storefronts (`/[handle]`) with themes, offers, appearance settings, and social links.
- **Commerce & Fulfillment** — Checkout with coupon support, order management, digital products, course players, and event tickets (`/orders`, `/p/[handle]/[slug]`).
- **Bookings & Calendar** — 1:1 / session availability, slot picking, and booking management (`/dashboard/bookings`).
- **Automations & Channel OAuth** — Automated DM/channel workflows with OAuth connection flows (`/dashboard/automations`, `/dashboard/channels`, `/oauth/channels/[channel]`).
- **Lead Magnets** — Gated public lead-capture pages with share dialogs and entry tracking (`/dashboard/lead-magnets`, `/g/[handle]/[slug]`).
- **Tap Links** — Smart deep-link redirects and link management (`/dashboard/links`, `/l/[slug]`).
- **Audience & Coupons** — Audience tracking, segmentation, and discount coupon workflows (`/dashboard/audience`).
- **Schedule & Communities** — Content/event scheduling and community management (`/dashboard/schedule`, `/dashboard/communities`).
- **AI Control Plane & MCP** — Built-in MCP server portal (`/mcp`, `/mcp.md`), WebMCP tools (`use-webmcp-tool`), and SEO/AEO endpoints (`/llms.txt`, `/pricing.md`, `/compare.md`, JSON-LD).
- **Analytics & Attribution** — Workspace analytics and payment integrations (`/dashboard/analytics`, `/dashboard/payments`).

## Tech Stack

- **Framework:** Next.js 15 (App Router, Turbopack), React 19, TypeScript
- **Styling:** Tailwind CSS v4, Lucide icons
- **Database:** Drizzle ORM with PostgreSQL (`@neondatabase/serverless`) or local embedded `@electric-sql/pglite`
- **Auth:** Better Auth
- **Email:** Resend
- **Validation & AI Protocols:** Zod v4, `@modelcontextprotocol/server`, `use-webmcp-tool`, `schema-dts`
- **Testing:** Vitest (unit/integration), Playwright (E2E)

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env.local` and fill in your values:

```bash
cp .env.example .env.local
```

Key variables (see [`.env.example`](./.env.example)):

| Variable | Description |
| --- | --- |
| `DB_DRIVER` | `pglite` (local embedded DB) or Postgres |
| `PGLITE_DATA_DIR` | Local PGlite data path (default `.pglite/tapflow`) |
| `DATABASE_URL` / `DIRECT_URL` | Neon / Postgres connection strings |
| `BETTER_AUTH_SECRET` | Secret used by Better Auth |
| `BETTER_AUTH_URL` | App auth base URL (default `http://localhost:3000`) |
| `APP_ENCRYPTION_KEY` | Encryption key for sensitive tokens |
| `RESEND_API_KEY` / `RESEND_FROM_EMAIL` | Email delivery via Resend |
| `UPLOAD_DIR` | Local upload directory (default `.uploads/tapflow`) |

### 3. Run database migrations

```bash
npm run db:migrate
```

### 4. Start the dev server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Next.js dev server with Turbopack |
| `npm run build` | Production build |
| `npm run start` | Start production server |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run db:migrate` | Run Drizzle database migrations |
| `npm test` | Run Vitest unit & integration tests |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:e2e` | Run Playwright E2E tests |

## Project Structure

```text
src/
├── app/
│   ├── (marketing)/       # Landing & marketing pages
│   ├── [handle]/          # Public creator storefronts
│   ├── api/               # REST & webhook routes (checkout, oauth, lead-magnets, bookings)
│   ├── dashboard/         # Creator studios (storefront, automations, bookings, links, etc.)
│   ├── g/[handle]/[slug]/ # Public lead magnet pages
│   ├── l/[slug]/          # Smart deep-link redirects
│   ├── oauth/             # Channel OAuth screens
│   ├── orders/            # Buyer order fulfillment views
│   └── p/[handle]/[slug]/ # Public product pages
├── components/            # Shared UI, dashboard studios, storefront & order components
├── db/                    # Drizzle schema, client & migrations
├── lib/                   # Shared utilities & environment config
└── modules/               # Domain modules (audience, automations, bookings, commerce, mcp, etc.)
tests/
├── unit/                  # Vitest unit tests
├── integration/           # Service-level integration tests
└── e2e/                   # Playwright end-to-end specs
```
