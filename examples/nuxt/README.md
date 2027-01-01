# ShotVerdict with Nuxt

Requires ShotVerdict v2.3.0+. File-system adapter: discovers safe
GET routes from `pages/*.vue (or app/pages/*.vue)` (route groups stripped, optional
`[[param]]` checks the bare path; dynamic `[param]`/destructive
routes skipped with reasons, never auto-checked). No framework
code is executed for discovery.

```bash
shotverdict routes --framework nuxt
shotverdict init --framework nuxt        # seeds safe routes
shotverdict check --framework nuxt       # app already running
shotverdict check --framework nuxt --start  # confirm dev-script plan
```

Copy `shotverdict.config.json` to your project root and adjust
`baseUrl` (default dev plan port 3000). Limits: routeRules/redirects, middleware auth and i18n locale prefixes are not applied —
verify with `routes` before trusting the list.

## Server-route form-state recipe (v3.0.0)

`form-states.config.json` adds scenarios for a Nuxt form posting
to a server route: fill an invalid email, submit, wait for the
`[role=alert]` error summary, and assert it is visible; plus a
filled-state scenario. It never submits a valid form, so no
record is created. Point the selectors at your markup, and keep
native validation from blocking the submit (`novalidate`) if you
want the server route's error state checked.
