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

## Form-state recipe (v3.1.0)

`form-states.config.json` adds scenarios for a Remix / React
Router action form: fill an invalid email, submit, wait for the
`[role=alert]` error summary your action returns via
`useActionData`, and assert it is visible; plus a filled-state
scenario. It never submits a valid form, so no record is created.
Point the selectors at your markup — if your error summary uses a
data attribute instead, swap the marker. Keep native validation
from blocking the submit (`noValidate` on the form) if you want
the action's error state checked.
