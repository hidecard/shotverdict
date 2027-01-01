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
