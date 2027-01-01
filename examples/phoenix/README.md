# ShotVerdict with Phoenix

Requires ShotVerdict v2.6.0+. Source-only adapter: `:phoenix` in `mix.exs` detection; safe GET routes parsed from `lib/*_web/router.ex` (`scope` prefixes, `pipe_through`/`live_session` auth, `get`/`live`/`resources` index+new; `:id`, authenticated pipelines, `forward` and LiveDashboard skipped with reasons). No Elixir is executed and `mix phx.routes` is never run.

```bash
shotverdict routes --framework phoenix
shotverdict init --framework phoenix        # seeds safe routes
shotverdict check --framework phoenix       # app already running
shotverdict check --framework phoenix --start  # confirm start plan
```

Copy `shotverdict.config.json` to your project root and adjust
`baseUrl`. Limits: plan `mix phx.server` port 4000 (config/dev.exs may differ); redirecting plugs without an auth-named plug are not detected — verify with `routes` before trusting
the list.
