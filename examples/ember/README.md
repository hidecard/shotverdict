# ShotVerdict with Ember

Requires ShotVerdict v2.6.0+. Source-only adapter: `ember-source` detection; safe GET routes parsed from `app/router.ts|js` `this.route()` nesting (custom `path:` honoured; `:param`, `*wildcard` and engine `this.mount` skipped with reasons). No JavaScript is executed for discovery.

```bash
shotverdict routes --framework ember
shotverdict init --framework ember        # seeds safe routes
shotverdict check --framework ember       # app already running
shotverdict check --framework ember --start  # confirm start plan
```

Copy `shotverdict.config.json` to your project root and adjust
`baseUrl`. Limits: dev plan port 4200 (`ember serve`); model hooks, beforeModel auth redirects and rootURL config are not applied — verify with `routes` before trusting
the list.
