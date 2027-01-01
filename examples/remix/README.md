# ShotVerdict with Remix / React Router

Requires ShotVerdict v2.4.0+. File-system adapter: discovers safe GET routes from `app/routes/` flat files (`_index` = `/`, dots separate segments, `($lang)` optional checks the bare path, `_layout` pathless segments stripped; `$param`/`$` splat and destructive routes skipped with reasons, `api.*` resource routes never listed).
No framework code is executed for discovery.

```bash
shotverdict routes --framework remix
shotverdict init --framework remix        # seeds safe routes
shotverdict check --framework remix       # app already running
shotverdict check --framework remix --start  # confirm dev-script plan
```

Copy `shotverdict.config.json` to your project root and adjust
`baseUrl` (default dev plan port 5173). Limits: loader redirects/auth, code-defined routes (`routes.ts`) and resource routes without a default export are not applied — a listed route may be data-only —
verify with `routes` before trusting the list.
