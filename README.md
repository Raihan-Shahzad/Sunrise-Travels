# Sunrise Travels

The Sunrise Travels website is a React and TypeScript application for a UK-based travel agency. It provides public pages for the agency's services, including flights, Hajj and Umrah, and contact information, alongside a restricted administrator area for managing Umrah package records.

**Live website:** https://sunrise-travels.pages.dev/  
**Admin area:** https://sunrise-travels.pages.dev/admin

## Features

### Public website

- Home page and agency information
- Flights information page
- Hajj information page
- Umrah information and package section
- Contact page
- Responsive layouts for desktop and mobile
- WhatsApp contact shortcut and prominent contact actions
- Contact and flight enquiry forms save the enquiry to the admin system before opening WhatsApp

### Administrator area

The `/admin` route is restricted to authorised administrator accounts.

- Sign in using a Supabase Auth account
- Verify administrator access against the `public.admin_users` table
- View, search and filter Umrah package records
- Create, edit, publish, archive and delete package records
- Manage package details such as name, price, dates, hotels, description and inclusions
- Manage customer enquiries: dashboard, filters, manual enquiry entry, the full
  interaction history, quotations and internal costs, follow-ups, assignment and
  an audit trail (see `artifacts/sunrise-travels/supabase/README.md`)
- Convert a pasted Sabre PNR into a customer-friendly flight summary, with copy
  and WhatsApp sharing (parsed in the browser; nothing is stored)

The public Umrah package cards and the admin package records are separate in the current source. The public page currently uses hard-coded package examples; it does not yet automatically display records created in the admin area. Device-based image uploads and hotel star-rating inputs are also not yet implemented in the current admin form.

## Technology

- **Frontend:** React, TypeScript and Vite
- **Styling:** Tailwind CSS
- **Routing:** Wouter
- **UI components:** Radix UI and Lucide React
- **Animation:** Framer Motion
- **Server state:** TanStack React Query
- **Backend services:** Supabase Auth and PostgREST
- **Hosting and deployment:** Cloudflare Pages
- **Source control:** GitHub

## Repository structure

```text
.
├── artifacts/
│   └── sunrise-travels/
│       ├── src/
│       │   ├── components/       # Shared UI and layout components
│       │   ├── lib/              # Shared helpers and site configuration
│       │   ├── pages/            # Home, flights, Hajj, Umrah, contact and admin pages
│       │   ├── App.tsx           # Application routes and providers
│       │   └── main.tsx          # React entry point
│       ├── index.html
│       ├── package.json
│       └── vite.config.ts
├── lib/                          # Shared workspace libraries
├── scripts/                      # Workspace scripts
├── package.json                  # Workspace scripts and package manager
├── pnpm-workspace.yaml
└── pnpm-lock.yaml
```

## Requirements

- Node.js 22 or a compatible current LTS release
- pnpm 10.26.1 (the repository's declared package manager)
- Access to the Supabase project for administrator functionality

## Run locally

Run commands from the repository root.

### 1. Install dependencies

```bash
corepack enable
pnpm install
```

### 2. Configure environment variables

The Vite configuration requires `PORT` and `BASE_PATH` to be set.

The administrator area also requires these public Supabase environment variables:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

Use the Project URL and **publishable** key from the Supabase project settings. Do not put a Supabase `service_role` key, secret key, database password or other privileged credential in frontend environment variables or commit them to Git.

### 3. Start the development server

**macOS / Linux / Git Bash:**

```bash
PORT=4173 BASE_PATH=/ pnpm --filter @workspace/sunrise-travels dev
```

**Windows PowerShell:**

```powershell
$env:PORT = "4173"
$env:BASE_PATH = "/"
pnpm --filter @workspace/sunrise-travels dev
```

Vite will print the local address when the server starts. Open that address in your browser.

## Build and type-check

Build the website:

```bash
PORT=4173 BASE_PATH=/ pnpm --filter @workspace/sunrise-travels build
```

Run the app's TypeScript check:

```bash
pnpm --filter @workspace/sunrise-travels typecheck
```

The Vite build output is written to:

```text
artifacts/sunrise-travels/dist/public
```

On Windows PowerShell, set `PORT` and `BASE_PATH` first as shown in the development instructions.

## Supabase setup

The admin area uses Supabase directly from the browser:

- **Authentication:** Supabase Auth email/password sign-in
- **Authorisation:** `public.admin_users` identifies accounts allowed to access the admin area; its `role` column (`admin` or `agent`) decides who can see every enquiry and reassign them
- **Package data:** `public.umrah_packages` stores Umrah package records
- **Enquiry data:** `public.enquiries`, `public.enquiry_interactions`, `public.enquiry_audit` and the website enquiry function, created by `artifacts/sunrise-travels/supabase/migrations/20261221120000_enquiry_management.sql`
- **REST API:** Supabase PostgREST is used for database requests

Apply the enquiry migration once in the Supabase SQL editor before using the
Enquiry Management section or the website enquiry forms — see
`artifacts/sunrise-travels/supabase/README.md` for the schema, access rules and
the (not yet connected) WhatsApp Business webhook requirements.

An administrator must have an authenticated Supabase account and a matching record in `public.admin_users`. Row Level Security (RLS) should remain enabled. Policies should grant only the minimum access required and should restrict administrator records and package changes to authorised users.

Configure the Supabase Auth URL settings to include the deployed website URL and its redirect paths. For the current Cloudflare Pages deployment, the site URL is:

```text
https://sunrise-travels.pages.dev
```

Do not disable RLS to work around permission errors. Review the table grants and RLS policies instead.

## Deploy with Cloudflare Pages

The production website is hosted on Cloudflare Pages.

Recommended project settings:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Build command | `PORT=4173 BASE_PATH=/ pnpm --filter @workspace/sunrise-travels build` |
| Build output directory | `artifacts/sunrise-travels/dist/public` |
| Root directory | Repository root |

Add the following under **Cloudflare Pages → Settings → Environment variables → Production**:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Add the same variables to the Preview environment if preview deployments need administrator functionality. Trigger a new deployment after changing environment variables.

Cloudflare Pages should deploy automatically when changes are pushed to the connected GitHub production branch.

## Routes

| Route | Page |
| --- | --- |
| `/` | Home |
| `/flights` | Flights |
| `/umrah` | Hajj and Umrah information |
| `/hajj` | Hajj |
| `/contact` | Contact |
| `/admin` | Administrator sign-in and package management |
| `/admin/enquiries` | Enquiry dashboard, filters and the enquiry list |
| `/admin/enquiries/new` | Manually add an enquiry |
| `/admin/enquiries/:id` | Individual enquiry record, interactions, costing and audit trail |
| `/admin/pnr` | PNR converter (no data is saved) |

## Important security notes

- Never commit `.env` files or credentials.
- Only use the Supabase publishable key in browser-side code.
- Never expose the Supabase service-role key or secret key in this repository's frontend.
- Keep RLS enabled on Supabase tables and Storage buckets.
- Grant administrator access only to trusted staff accounts.
- Do not rely on hiding the `/admin` URL as a security measure; enforce access through Supabase Auth, database grants and RLS policies.

## Making changes

1. Create a branch or make changes on your working branch.
2. Install dependencies with `pnpm install` if needed.
3. Run the relevant type-check and production build before committing.
4. Commit and push your changes to GitHub.
5. Check the Cloudflare Pages deployment log and test the live site after deployment.

---

For deployment or database changes, make sure the corresponding Cloudflare and Supabase configuration is updated as well as the application code.
