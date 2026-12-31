# ShotVerdict with Next.js

A copy-paste setup for running **ShotVerdict** against a Next.js App Router or Pages Router app (local dev server, production build, and GitHub Actions CI).

> **Note:** Security checks in ShotVerdict are **passive** (headers, cookie flags, rendered DOM). They complement—and do not replace—application security testing.

## 1. Install

Requires Node.js 18+:

```bash
npm install -D shotverdict
npx playwright install chromium
```

## 2. Copy the Config

Copy [`shotverdict.config.json`](./shotverdict.config.json) into your Next.js project root and update `routes` (and `security.sensitiveRoutes`) to match your app.

The example checks **3 routes × 2 viewports (`phone` 390×844, `desktop` 1280×800) × 2 themes (`light`, `dark`)** with:

- `ignoreSelectors`: skips Next.js dev overlay elements (`#__next-build-watcher`, `nextjs-portal`).
- `severityOverrides`: sets `security-header` to `warn` while iterating locally (raise it to `"error"` when testing a production build with headers configured in `next.config.*`).
- `security.profile`: `"balanced"` with common sensitive routes prelisted.

## 3. Run Against Local Dev Server

In terminal 1:

```bash
npm run dev
```

In terminal 2:

```bash
npx shotverdict check
```

To fail on warnings too (strict check):

```bash
npx shotverdict check --fail-on warn
```

## 4. Run Against a Production Build

Testing `next build && next start` matches real asset bundling, `next/image` optimization, and response headers configured in `next.config.*` much more closely than `next dev`:

```bash
npm run build
npx next start -p 3000 &
SERVER_PID=$!

# Wait until Next.js responds, then run ShotVerdict
for i in $(seq 1 30); do
  curl -sf http://localhost:3000 >/dev/null && break
  sleep 1
done

npx shotverdict check --fail-on error
EXIT_CODE=$?
kill $SERVER_PID
exit $EXIT_CODE
```

## 5. GitHub Actions CI Example

Add `.github/workflows/visual-qa.yml`:

```yaml
name: Visual QA
on:
  pull_request:

jobs:
  shotverdict:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci
      - run: npm run build
      - name: Start Next.js production server
        run: |
          npx next start -p 3000 &
          for i in $(seq 1 30); do
            curl -sf http://localhost:3000 >/dev/null && exit 0
            sleep 1
          done
          echo "Server failed to start" >&2
          exit 1
      - uses: hidecard/shotverdict@main
        with:
          url: http://localhost:3000
          config: shotverdict.config.json
          fail-on: error
```

*(Optionally add `sarif: shotverdict.sarif` to upload findings to GitHub code scanning, or `baseline: shotverdict-baseline.json` when adopting on an existing app.)*

## Next.js-Specific Tips

- **Fonts & hydration:** Prefer `next/font` so web fonts load locally without network flake or layout shift between renders.
- **Dev overlay noise:** Keep `ignoreSelectors` for `nextjs-portal` and `#__next-build-watcher` when running against `next dev`; test `next build && next start` in CI so dev tooling is absent.
- **Images (`next/image`):** Always provide accurate `width`/`height` (or `fill` with a sized parent) and `alt` text to avoid `stretched-image`, `broken-image`, and layout-shift findings.
- **Fixed / sticky headers & safe areas:** Check mobile (`390×844`) reports closely for fixed navbars overlapping anchor targets or tight bottom spacing. Add `padding-bottom: env(safe-area-inset-bottom)` for fixed bottom bars.
- **Security headers in production:** Configure `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy` via `headers()` in `next.config.*` (or middleware), then set `"security-header": "error"` in `severityOverrides`.
- **Add to `.gitignore`:** Ignore `shotverdict-report/` so generated HTML reports and screenshot crops aren't committed.
