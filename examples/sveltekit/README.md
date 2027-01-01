# ShotVerdict with SvelteKit

Requires ShotVerdict v2.3.0+. File-system adapter: discovers safe
GET routes from `src/routes/+page.svelte` (route groups stripped, optional
`[[param]]` checks the bare path; dynamic `[param]`/destructive
routes skipped with reasons, never auto-checked). No framework
code is executed for discovery.

```bash
shotverdict routes --framework sveltekit
shotverdict init --framework sveltekit        # seeds safe routes
shotverdict check --framework sveltekit       # app already running
shotverdict check --framework sveltekit --start  # confirm dev-script plan
```

Copy `shotverdict.config.json` to your project root and adjust
`baseUrl` (default dev plan port 5173). Limits: hooks.server auth, load-function redirects and adapter base paths are not applied —
verify with `routes` before trusting the list.

## Form-action recipe (v3.0.0)

`form-actions.config.json` adds scenarios for a SvelteKit form
action (`use:enhance`): fill an invalid email, submit, wait for
the `[data-form-error]` summary your action returns via
`form?.error`, and assert it is visible; plus a filled-state
scenario. It never submits a valid form, so no record is
created. Point the selectors at your markup — if your error
summary uses `role="alert"` instead, swap the marker. Keep
native validation from blocking the submit (`novalidate` on the
form) if you want the server action's error state checked.
