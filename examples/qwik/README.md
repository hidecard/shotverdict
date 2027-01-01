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
