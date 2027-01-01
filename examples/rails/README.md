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

## Turbo form-state recipe (v2.8.0)

`turbo-form.config.json` checks a Turbo-driven form in its error
and filled states, not just on first paint: scenarios fill fields,
submit an invalid email, wait for the `turbo-frame` response to
swap in `.field_with_errors` / `#error_explanation`, and assert the
error summary is visible — each state is its own labelled render
in the report. Adjust the route, the `turbo-frame#contact_form`
id and the `#contact_*` selectors to your form (Rails generates
`#<model>_<field>`). The recipe never submits a valid form, so no
record is created; point it at a dev/test database anyway. If your
form is not wrapped in a turbo-frame, wait on
`#error_explanation` directly instead.
