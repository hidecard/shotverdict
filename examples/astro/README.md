# ShotVerdict with Astro

Requires ShotVerdict v2.3.0+. File-system adapter: discovers safe
GET routes from `src/pages/*.{astro,md,mdx,html}` (route groups stripped, optional
`[[param]]` checks the bare path; dynamic `[param]`/destructive
routes skipped with reasons, never auto-checked). No framework
code is executed for discovery.

```bash
shotverdict routes --framework astro
shotverdict init --framework astro        # seeds safe routes
shotverdict check --framework astro       # app already running
shotverdict check --framework astro --start  # confirm dev-script plan
```

Copy `shotverdict.config.json` to your project root and adjust
`baseUrl` (default dev plan port 4321). Limits: redirects, middleware and base/i18n config are not applied; getStaticPaths routes stay dynamic-skipped —
verify with `routes` before trusting the list.

## Form-state recipe (v3.1.0)

`form-states.config.json` adds scenarios for an Astro Actions /
endpoint form: fill an invalid email, submit, wait for the
`[data-form-error]` summary your action result renders, and assert
it is visible; plus a filled-state scenario. It never submits a
valid form, so no record is created. Point the selectors at your
markup — if your error summary uses `role="alert"` instead, swap
the marker. Keep native validation from blocking the submit
(`novalidate` on the form) if you want the server action's error
state checked.
