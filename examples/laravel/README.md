# ShotVerdict with Laravel

Requires ShotVerdict v2.1.0+ (adapter since v1.7.0). Source-only
adapter: parses `routes/web.php` (no PHP executed), safe GET routes
only (required parameters, auth middleware and destructive names are
skipped with reasons).

```bash
shotverdict routes --framework laravel
shotverdict init --framework laravel          # seeds safe routes
shotverdict check --framework laravel         # app already running
shotverdict check --framework laravel --start # confirm php artisan serve plan
```

Copy `shotverdict.config.json` to your project root and adjust
`baseUrl` (default plan: `php artisan serve` on 127.0.0.1:8000).
Route groups/prefixes are flagged, not applied — verify the list
with `routes` before gating CI on it. `github-workflow.yml` is a
starting CI recipe (copy to `.github/workflows/shotverdict.yml`);
adjust the PHP version and database setup to your app.

## Form-state recipe (v2.9.0)

`form-states.config.json` checks a Laravel form in its `@error`
and filled states, not just on first paint: scenarios fill fields,
submit an invalid email, wait for the `.invalid-feedback` element
Blade renders from `@error('email')` (Bootstrap markup; Breeze /
Jetstream `x-input-error` renders a `text-red-600` paragraph —
change the selector to match yours), and assert it is visible —
each state is its own labelled render. Adjust the route and the
`#name`/`#email`/`#message` selectors to your form's field ids.
The recipe never submits a valid form, so no record is created;
point it at a dev/test database anyway. Note the browser's
built-in `type="email"` validation can block the submit before
Laravel sees it — add `novalidate` to the form if the error state
never appears. CSRF is handled by the real browser session, like
a user.
