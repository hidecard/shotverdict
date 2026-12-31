# ShotVerdict with Rails

Requires ShotVerdict v1.9.0+. Source-only adapter: parses
`config/routes.rb` (no Ruby executed), safe GET routes only
(`root`, `get`, `resources` index/new; `:id`/auth/destructive
skipped with reasons).

```bash
shotverdict routes --framework rails
shotverdict init --framework rails         # seeds safe routes
shotverdict check --framework rails        # app already running
shotverdict check --framework rails --start   # confirm bin/rails server plan
```

Copy `shotverdict.config.json` to your app root and adjust `baseUrl`
(default plan: `bin/rails server -b 127.0.0.1 -p 3000`). Engine
mounts, constraints and Devise routes are not expanded — verify
with `routes`.
