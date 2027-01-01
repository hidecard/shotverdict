# ShotVerdict with Angular

Requires ShotVerdict v2.6.0+. Source-only adapter: `@angular/core` detection; safe GET routes parsed from the Routes array in `app.routes.ts` / `app-routing.module.ts` (children nested, `loadChildren` followed when it resolves inside the project; `:param`, `**` wildcard, redirect and `canActivate`/`canMatch`-guarded routes skipped with reasons). No TypeScript is executed for discovery.

```bash
shotverdict routes --framework angular
shotverdict init --framework angular        # seeds safe routes
shotverdict check --framework angular       # app already running
shotverdict check --framework angular --start  # confirm start plan
```

Copy `shotverdict.config.json` to your project root and adjust
`baseUrl`. Limits: dev plan port 4200 (`ng serve`); functional guards not named canActivate/canMatch, resolvers and APP_BASE_HREF/locale prefixes are not applied — verify with `routes` before trusting
the list.
