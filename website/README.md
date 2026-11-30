# HRMS Pro — Human Resource Management System

A complete, production-ready HRMS built with **Next.js 16**, **TypeScript**, **Prisma** and **Tailwind CSS / shadcn/ui**. Bilingual (English 🇬🇧 / မြန်မာ 🇲🇲), responsive (320px+), with a customizable theme system.

![HRMS](https://img.shields.io/badge/Next.js-16-black) ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6) ![Prisma](https://img.shields.io/badge/Prisma-6-2D3748) ![License](https://img.shields.io/badge/license-MIT-green)

---

## ✨ Features

| Module | Highlights |
| --- | --- |
| 🔐 Authentication | JWT sessions (HTTP-only cookies), bcrypt hashing, RBAC (SUPER_ADMIN / ADMIN / HR / MANAGER / EMPLOYEE) |
| 🛡 Roles & Permissions | Superadmin-only page to **create custom roles** and edit each role's **per-module permission matrix** (No access / View / Create / Update / Delete) — changes apply live, no re-login needed |
| 👤 Users | Superadmin-only page to create / edit / delete login accounts: role assignment, employee linking, password reset, per-user module overrides |
| 🏢 Companies | Group-of-companies model (holding → subsidiaries), dedicated Companies page with stats, company-only org tree, CRUD (superadmin) |
| 🏬 Departments | Hierarchical departments scoped per company, department head assignment, **Organization Chart & Tree** with All / Companies / Departments views |
| 🧭 Company Scope | Superadmin company selector in the sidebar — "All companies" or a single subsidiary; admins are pinned to their own company's data |
| 👥 Employees | Full CRUD, employee profiles, employment history, manager tree, employee photos |
| 🕒 Attendance | Check-in / check-out, late grace, manual correction (admin), Yangon timezone aware |
| 🌴 Leave | Leave types, yearly balances, request → approve/reject workflow |
| 📅 Shifts | Shift definitions and employee shift assignment |
| 💰 Payroll | Period generation, line-item approval, pay runs, CSV export (MMK, exact integer arithmetic) |
| 🎯 Recruitment | Job openings, candidates, pipeline stages, interviews |
| 📈 Performance | Review cycles, goal scoring, employee reviews |
| 🎓 Training | Courses, instructors, sessions, enrollment tracking |
| 📄 Documents | Company / employee document storage with metadata |
| 💻 Assets | Asset registry, assignment & return lifecycle |
| 📣 Announcements | Company-wide & targeted announcements |
| 🙋 Self Service | Employee profile, personal dashboard, notifications |
| 📊 Reports | Headcount, turnover, attendance, leave, payroll reports |
| ⚙️ Settings | Branding (logos, favicon, login background), **theme color presets**, font scale, localization, work rules |
| 🛡 Audit Logs | Immutable action trail with actor, action and timestamp |
| 🔎 Global Search | Navbar quick search across employees, departments, companies and positions (company-scoped) |

**Organization charts**: the Departments page renders a zoomable chart plus an expandable tree in three views — **All** (whole group: companies + their departments), **Companies** (holding → subsidiaries only) and **Departments** (one selected company with its own department tree). Non-superadmins always see only their own company's structure.

**UI/UX**: Figma-inspired dashboard design · light/dark/system modes · multiple accent theme presets · English/Burmese language toggle · fully responsive with mobile drawer navigation.

---

## 🧰 Tech Stack

- **Framework**: Next.js 16 (App Router) + React 19 + TypeScript 5 (strict, no `any`)
- **Styling**: Tailwind CSS 4 + shadcn/ui (New York) + Lucide icons
- **Database**: Prisma ORM — PostgreSQL (Neon DB ready)
- **Auth**: Custom JWT (jose) + bcryptjs, HTTP-only cookies
- **Charts**: Recharts · **State**: TanStack Query + Zustand · **Validation**: Zod + React Hook Form
- **i18n**: Custom en/my dictionary system with locale-aware font scaling
- **Runtime**: Bun (recommended) or Node.js 20.9+

---

## 📋 Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| [Bun](https://bun.sh) | ≥ 1.1 | **Recommended** — fastest install & runtime |
| or Node.js | ≥ 20.9 | Required by Next.js 16 (use npm/pnpm/yarn if you prefer) |
| Git | any | |

---

## 🚀 Quick Start (Local)

```bash
# 1. Clone the repository
git clone <your-repo-url> hrms
cd hrms

# 2. Install dependencies
bun install        # or: npm install

# 3. Create your environment file and set DATABASE_URL (PostgreSQL / Neon)
cp .env.example .env

# 4. Generate a strong AUTH_SECRET
bun run secret:generate

# 5. Generate Prisma Client, push schema, and seed demo data
bun run db:setup   # or: bun run db setup

# 6. Start the dev server
bun run dev        # or: npm run dev
```

Open **http://localhost:3000** → you'll be redirected to the login page.

> The dev server runs on port **3000**. If it's occupied: `PORT=3001 bun run dev`

---

## 🔑 Demo Accounts

After seeding, log in with any of these (also shown on the login screen):

| Role | Email | Password | Company scope |
| --- | --- | --- | --- |
| SUPER_ADMIN | `superadmin@hrms.local` | `Super@123` | Whole group + company selector in the sidebar |
| ADMIN | `admin@hrms.local` | `Admin@123` | Pinned to their company (Myanmar Technologies) |
| HR | `su.su@hrms.local` | `Hr@123456` | Pinned to their company (MT Group Holding) |
| MANAGER | `kyaw.myint@hrms.local` | `Emp@123456` | Pinned to their company (Myanmar Technologies) |
| EMPLOYEE | `user@hrms.local` | `User@123` | Custom demo permission: can view Departments |

Each role sees a different scope of the sidebar and API permissions (RBAC). The 5 system roles are seeded automatically; **super admins can create new custom roles** on the *Roles & Permissions* page and edit what each role can do in every module (No access / View / Create / Update / Delete) — edits take effect for logged-in users immediately. Super admins can additionally fine-tune **per-user module permissions** on the *Users* page. Selecting the **main (holding) company** in the sidebar scope selector shows the whole group's data.

---

## 🔧 Environment Variables

`.env` (see `.env.example`):

```env
# PostgreSQL / Neon DB connection string
DATABASE_URL="postgresql://neondb_owner:PASSWORD@ep-your-endpoint-pooler.region.aws.neon.tech/neondb?sslmode=require"

# JWT signing secret — REQUIRED in production
AUTH_SECRET="replace-with-a-long-random-string"
```

Generate a strong secret:

```bash
bun run secret:generate
```

---

## 📜 Scripts

| Command | Description |
| --- | --- |
| `bun run dev` | Start dev server on port 3000 |
| `bun run build` | Generate Prisma Client + production build |
| `bun run start` | Run the production server |
| `bun run lint` | ESLint check |
| `bun run db:setup` | Generate client + push schema + seed demo data (also works as `bun run db setup`) |
| `bun run db:push` | Push `prisma/schema.prisma` to the database |
| `bun run db:generate` | Regenerate Prisma Client |
| `bun run db:migrate` | Create & apply a dev migration |
| `bun run db:reset` | Reset tables and re-seed demo data |
| `bun run db:seed` | Seed demo data (`bun prisma/seed.ts`, idempotent) |
| `bun run secret:generate` | Generate & save `AUTH_SECRET` in `.env` |

**Useful resets:**

```bash
# Full clean slate (drops tables, pushes schema, re-seeds demo data)
bun run db:reset

# Changed the schema? Push + regenerate + seed
bun run db:setup
```

---

## 🗂 Project Structure

```text
prisma/
├── schema.prisma          # Data model (20+ models)
└── seed.ts                # Demo data seeder
db/                        # SQLite database file (git-ignored)
src/
├── app/
│   ├── login/            # Login page
│   ├── dashboard/        # All HR modules (18 pages)
│   │   ├── page.tsx      # Dashboard home (charts & stats)
│   │   ├── employees/    # + [id] detail page
│   │   ├── departments/ · positions… · settings/ · profile/
│   │   └── …
│   └── api/              # REST API routes (route handlers)
│       ├── auth/         # login / logout / me / change-password
│       ├── employees/ · departments/ · attendance/ · payroll/ …
│       └── settings/     # incl. /public for branding config
├── components/
│   ├── ui/               # shadcn/ui primitives
│   ├── layout/           # App shell (sidebar + topbar)
│   └── features/         # Per-module client components
├── lib/
│   ├── i18n/             # en/my dictionaries + context
│   ├── auth.ts · jwt.ts  # Session & RBAC helpers
│   ├── theme-presets.ts  # Accent color presets
│   ├── settings.ts · constants.ts · db.ts
│   └── …
└── hooks/                # use-toast, use-mobile
```

---

## 🌐 Language & Theme

- **Language**: Toggle EN 🇬🇧 / MY 🇲🇲 from the topbar. Burmese text renders slightly smaller for optical balance. Preference is remembered per browser.
- **Theme mode**: Light / Dark / System (next-themes).
- **Accent presets**: Admins can switch color presets (Gold/Figma default, Emerald, Violet, Rose, etc.), corner radius, sidebar style and font scale under **Dashboard → Settings → Appearance**. Saved server-side and applied globally via CSS variables.

---

## 🏭 Production Build

```bash
bun run build
bun run start        # serves the standalone build (default :3000)
```

Checklist before going live:

1. Set a strong `AUTH_SECRET` in `.env`.
2. Use a real database — see below.
3. Change all demo passwords or remove seeded users.
4. Put the app behind HTTPS (cookies switch to `secure` automatically when `NODE_ENV=production`).

### Deploying to Vercel + Neon DB

1. Create a PostgreSQL database in [Neon](https://neon.tech) and copy the pooled connection string (`-pooler` host with `?sslmode=require`).
2. Add Environment Variables in your Vercel Project Settings:
   - `DATABASE_URL` = your Neon pooled PostgreSQL connection string
   - `AUTH_SECRET` = strong random secret (generate locally via `bun run secret:generate`)
3. Push the schema and seed demo data once against Neon:

```bash
bun run db:setup
```

4. Deploy on Vercel — `bun run build` runs `prisma generate && next build`, and `next.config.ts` automatically uses Vercel's native output when `VERCEL` is set (and `standalone` for local/Docker builds).

> Note: On Vercel serverless functions, local disk storage (`/public/uploads`) is read-only — provide external image/document URLs for branding or attachments unless using external object storage.

---

## 🧯 Troubleshooting

| Problem | Fix |
| --- | --- |
| `Prisma Client did not initialize` | Run `bun run db:generate` |
| Login fails with seeded users | Re-seed: `bun prisma/seed.ts` |
| DB seems stale / schema mismatch | `bun run db:push` |
| Port 3000 already in use | `PORT=3001 bun run dev` |
| Blank charts / empty dashboard | Seed data hasn't run — run the seeder |
| Burmese text renders oddly | Ensure a Myanmar-capable font (e.g. Padauk/Noto Sans Myanmar) is installed on the client OS |

---

## 📄 License

MIT — free to use and modify for your organization.



###### DOCKER DEVELOPYMENT FOR PRODUCTION (HTTPS)

