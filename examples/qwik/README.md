# ShotVerdict with Qwik City

Requires ShotVerdict v2.4.0+. File-system adapter: discovers safe GET routes from `src/routes/**/index.{tsx,jsx,md,mdx}` (route groups stripped, optional `[[param]]` checks the bare path; `[param]`/`[...rest]` and destructive routes skipped with reasons, `layout`/`plugin@` files never listed).
No framework code is executed for discovery.

```bash
shotverdict routes --framework qwik
shotverdict init --framework qwik        # seeds safe routes
shotverdict check --framework qwik       # app already running
shotverdict check --framework qwik --start  # confirm dev-script plan
```

Copy `shotverdict.config.json` to your project root and adjust
`baseUrl` (default dev plan port 5173). Limits: onRequest auth/redirects, rewrite rules and trailing-slash config are not applied; `vite preview` defaults to port 4173 —
verify with `routes` before trusting the list.

## Form-state recipe (v3.2.0)

`form-states.config.json` adds scenarios for a Qwik City
`routeAction$` form: fill an invalid email, submit, wait for the
`[role=alert]` error summary the action returns, and assert it is
visible; plus a filled-state scenario. It never submits a valid
form, so no record is created. Point the selectors at your
markup — if your error summary uses a data attribute instead,
swap the marker. Keep native validation from blocking the submit
(`noValidate` on the form) if you want the action's error state
checked.
