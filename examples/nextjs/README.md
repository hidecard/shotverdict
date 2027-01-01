# ShotVerdict with Next.js

Example config + CI workflow for checking a Next.js app (App Router or
Pages Router — ShotVerdict checks the running app over HTTP, so the
router does not matter) on phone + desktop, light + dark, with
text-expansion and reduced-motion renders, passive security checks and
a network inventory. Requires ShotVerdict v1.5.0+.

Files here:

- [`shotverdict.config.json`](shotverdict.config.json) — copy to your
  repo root, adjust `routes` (and `baseUrl` if you do not run on
  port 3000).
- [`github-workflow.yml`](github-workflow.yml) — copy to
  `.github/workflows/shotverdict.yml`.

## Local run

```bash
npm install -D shotverdict
npx playwright install chromium   # Linux: npx playwright install --with-deps chromium

# Terminal 1: production build is the honest target (dev mode adds
# overlays and unoptimized assets; the config ignores nextjs-portal,
# the dev overlay element, so dev works too)
npm run build
npm run start                     # http://localhost:3000

# Terminal 2:
npx shotverdict check --config shotverdict.config.json
```

Or against the dev server: `npm run dev`, then the same check command.
Exit codes: `0` clean, `1` error-severity findings, `2` page/config
problem (including INCOMPLETE renders — e.g. the app was not running).

What the example config turns on, and why:

- `routes: ["/", "/pricing", "/docs"]` — replace with your real
  routes. Auth-walled routes need a session ShotVerdict does not have;
  check public routes, or run against a preview/staging deployment
  with test data. A login redirect page is checked as the page it is,
  not as your app — watch for that in the report.
- `expandPercent: 40` — also renders with visible text lengthened 40%
  (longer translations). Drop it if you ship one language only.
- `reducedMotion: true` + `"reduced-motion": "error"` — renders with
  `prefers-reduced-motion: reduce` emulated and fails on animations,
  transitions or smooth scrolling that still run. Gate motion behind
  `@media (prefers-reduced-motion: no-preference)` (Tailwind:
  `motion-safe:` variants) to pass.
- `"focus-visible": "error"` — keyboard focus must be visible.
- `security.sensitiveRoutes` — document routes that must send
  `Cache-Control: no-store`. These are page routes; API routes
  (`/api/*`) are not documents and are not checked by this rule.
- `sarif` — writes `shotverdict.sarif` for GitHub code scanning.

Renders per route with this config: phone/desktop × light/dark ×
(normal + expanded + reduced-motion) = 12. Add `"fontScale": 130` for
bigger-user-font renders, `"stressScripts": true` for Arabic-RTL /
Devanagari sample-text renders, and interactive states with
`scenarios` (a missing selector marks that render INCOMPLETE, exit 2 —
only add selectors that exist on the listed routes):

```json
"scenarios": [
  { "name": "mobile menu open", "routes": ["/"],
    "actions": [{ "type": "click", "selector": "#menu-button" }] }
]
```

## Baseline (adopt on an existing app)

If the first run reports known findings you accept for now, record
them once and gate CI on new findings only:

```bash
npx shotverdict check --config shotverdict.config.json \
  --write-baseline shotverdict-baseline.json   # review + commit this file
```

Then add `"baseline": "shotverdict-baseline.json"` to the config.
Refresh the baseline as findings get fixed so it shrinks.

## Security headers in Next.js

The passive security checks judge the main document's headers. Set
them in `next.config.js` (adjust the CSP to what your app loads —
start from `report-only` if you are unsure):

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: "default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
        ],
      },
      {
        source: '/account/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store' }],
      },
    ];
  },
};
module.exports = nextConfig;
```

Notes:

- HSTS is only judged on https; your hosting platform (Vercel etc.)
  usually adds it in production. Local http runs will not warn for it.
- The network inventory in the terminal/report/evidence shows what
  each route actually fetched (by type and domain, first- vs
  third-party) — useful for spotting a surprise analytics/font/script
  origin. It is counts only, not a performance budget.
- `next/image`, `next/font` and streaming/RSC need no special config:
  ShotVerdict waits for load + fonts and auto-scrolls to trigger
  lazy content before checking.

## Server-action form-state recipe (v2.9.0)

`server-action-form.config.json` checks a Next.js server-action
form in its error-summary and filled states: scenarios fill
fields, submit an invalid email, wait for the `[role=alert]`
error summary your action returns via `useActionState` (rename
the selector if your summary uses a class instead), and assert it
is visible — each state is its own labelled render. Adjust the
route and the `#name`/`#email`/`#message` selectors to your form.
The recipe never submits a valid form, so the action creates no
record; point it at a dev/preview deployment with test data
anyway. Note the browser's built-in `type="email"` validation
can block the submit before the action runs — add `noValidate`
to the form if the error state never appears.
