# ShotVerdict with SolidStart

Requires ShotVerdict v2.4.0+. File-system adapter: discovers safe GET routes from `src/routes/*.{tsx,jsx,md,mdx}` (`index` stripped, route groups stripped, optional `[[param]]` checks the bare path; `[param]`/`[...404]` catch-all and destructive routes skipped with reasons, `api/` and `.ts` API routes never listed).
No framework code is executed for discovery.

```bash
shotverdict routes --framework solidstart
shotverdict init --framework solidstart        # seeds safe routes
shotverdict check --framework solidstart       # app already running
shotverdict check --framework solidstart --start  # confirm dev-script plan
```

Copy `shotverdict.config.json` to your project root and adjust
`baseUrl` (default dev plan port 3000). Limits: middleware auth, preload redirects and base config are not applied —
verify with `routes` before trusting the list.

## Form-state recipe (v3.2.0)

`form-states.config.json` adds scenarios for a SolidStart action
form: fill an invalid email, submit, wait for the `[role=alert]`
error summary your action returns, and assert it is visible; plus
a filled-state scenario. It never submits a valid form, so no
record is created. Point the selectors at your markup — if your
error summary uses a data attribute instead, swap the marker.
Keep native validation from blocking the submit (`noValidate` on
the form) if you want the action's error state checked.
