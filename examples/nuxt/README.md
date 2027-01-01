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
