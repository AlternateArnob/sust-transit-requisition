# SUST Transit — Frontend

React 19 · TypeScript · Vite · Tailwind CSS v4 · TanStack Query · React Router 7.
All data comes from the backend API (`../backend`); nothing is kept in `localStorage`.

## Setup

```bash
npm ci
cp .env.example .env          # VITE_API_BASE_URL, e.g. http://localhost:4000/api/v1
npm run dev                   # http://localhost:5173
```

The backend must be running (see [`../backend/README.md`](../backend/README.md)). On Vercel,
`vercel.json` forwards `/api/*` to the hosted API and serves `index.html` for every page URL.

## Scripts

| Command             | Purpose                                                     |
| ------------------- | ----------------------------------------------------------- |
| `npm run dev`       | Dev server with hot reload                                  |
| `npm run build`     | Type-check, then production build in `dist/`                |
| `npm run preview`   | Serve the production build locally                          |
| `npm run typecheck` | TypeScript only                                             |
| `npm run lint`      | ESLint (`npm run lint:fix` also sorts imports)              |
| `npm run format`    | Prettier (`npm run format:check` to check only)             |
| `npm test`          | Unit and component tests (Vitest; components run in jsdom)  |
| `npm run e2e`       | Browser journeys against the real API (see `e2e/README.md`) |

CI (`.github/workflows/frontend-ci.yml`) runs format check, lint, type-check, tests and build.

## Folder structure

```
src/
  app/            router, route paths (paths.ts), layouts, 404 and error pages
  features/       one folder per area: auth, dashboard, directory, fleet, mileage,
                  notifications, requisitions, slips, users
    <feature>/
      pages/      route components (each one is loaded on demand)
      components/ pieces used by that feature's pages
      hooks/      TanStack Query hooks for that feature's data
      utils/      pure helpers, with *.test.ts beside them
  shared/
    api/          the HTTP client (client.ts) and one module per API resource
    ui/           shared components: Button, Input, Select, Textarea, FormField, Modal,
                  useConfirm, DataTable, Tabs, FilterBar, ErrorBanner, Spinner, …
    utils/        permissions.ts, date.ts (Dhaka time), validators
  types/          domain types shared across features
  test/           helpers for component tests
```

## Conventions

- **Routes.** Page URLs live in `src/app/paths.ts` (`PATHS`, `pathTo`); never type a URL string.
- **Roles.** Ask `src/shared/utils/permissions.ts` (`isDepartmentHead`, `homePathFor`, …) instead of
  comparing `role === "..."`. The server checks everything again.
- **UI.** Use the shared components in `src/shared/ui`. Form fields go in a `FormField`, which links
  the label, help text and error to the control. `variant="form"` gives the applicant-form look.
- **Headers.** Public pages use `PublicHeader`; the /admin shell uses `Navbar` + `Sidebar`; applicant
  and Head pages use `ApplicantHeader`. All are white, start with `BrandLink` (logo → home page) and
  mark the current page with `navItemClass` (a soft tint, no underline). Profile and Log out live in
  `AccountMenu`.
- **Lists.** `DataTable` takes `isLoading` and `error`, so a failed request never looks like an empty
  list.
- **Icons.** [Lucide](https://lucide.dev) (`lucide-react`) only, imported per icon. Pass them to
  `Button` / `ButtonLink` / `Input` / `StatCard` through their `icon` prop; elsewhere set
  `aria-hidden="true"` and a size class (`h-4 w-4` beside text). Icons go on create, edit, delete,
  workflow, download and navigation actions; plain Cancel / Save buttons stay text-only. An icon
  never replaces a label, except on icon-only buttons, which need an `aria-label`.
- **Confirmations.** `useConfirm()`, never `window.confirm` (ESLint enforces it).
- **Dates.** `formatDate`, `formatDateTime`, `formatTime`, `todayInDhaka` from
  `src/shared/utils/date.ts`. Everything is shown in Dhaka time (ESLint blocks `toLocaleDateString`).
- **Errors.** `<ErrorBanner>{message}</ErrorBanner>` or `<ErrorBanner error={caught} />`; it renders
  nothing when there is no message.
- **Imports.** `@/` is `src/`. Imports are sorted by ESLint (`npm run lint:fix`).
