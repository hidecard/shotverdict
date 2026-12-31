# ShotVerdict with Django

Requires ShotVerdict v1.9.0+. Source-only adapter: parses `urls.py`
(`include()` followed, no Python executed), safe GET routes only
(params/admin/login/regex skipped with reasons).

```bash
shotverdict routes --framework django
shotverdict init --framework django        # seeds safe routes
shotverdict check --framework django       # app already running
shotverdict check --framework django --start  # confirm runserver plan
```

Copy `shotverdict.config.json` to your project root and adjust
`baseUrl` (default plan: `python manage.py runserver 127.0.0.1:8000`).
Middleware/login-required views not visible in `urls.py` and
`i18n_patterns` prefixes are not applied — verify with `routes`.
