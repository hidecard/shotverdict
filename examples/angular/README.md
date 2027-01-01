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

## Form-state recipe (v3.3.0)

`form-states.config.json` checks an Angular reactive form's error
state: fill an invalid email, submit, wait for the `[role=alert]`
error summary (render it with `*ngIf`/`@if` when the form group is
invalid and submitted, e.g. from `form.errors` or a server error),
assert it is visible — plus a filled state that never submits a
valid form, so no record is created. Adjust the `#name`/`#email`/
`#message` selectors to your form controls. Note: Angular forms
add `novalidate` by default, so the invalid email reaches your
validators instead of being stopped by the browser.
