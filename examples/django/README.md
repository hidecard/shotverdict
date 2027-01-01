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

## Form-state recipe (v2.8.0)

`form-states.config.json` checks a Django form in its error and
filled states, not just on first paint: scenarios fill fields,
submit an invalid email, wait for the `.errorlist` Django renders
on the re-rendered form, and assert it is visible — each state is
its own labelled render in the report. Adjust the route and the
`#id_*` selectors to your form's field ids (Django generates
`id_<field>`). The recipe never submits a valid form, so no record
is created; point it at a dev/test database anyway. Note the
browser's built-in `type="email"` validation can block the submit
before Django sees it — use `novalidate` on the form (or a text
input) if the errorlist state never appears.
