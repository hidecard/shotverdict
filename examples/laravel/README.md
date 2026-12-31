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
