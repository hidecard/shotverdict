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

## Livewire file-upload recipe (v3.7.0)

`livewire-upload.config.json` checks Livewire upload states with
the scenario `upload` action: it sets a local test file on the
`wire:model` file input (`input[type=file]`), then waits for the
`.upload-entry` your component renders for the selected file
(and, in the second scenario, the `progress` / `.upload-progress`
element) and asserts it is visible — each state is its own
labelled render. If your component shows a `[wire:loading]`
indicator instead of a progress element, swap that selector in
(escape the colon in CSS: `[wire\\:loading]`; it is only visible
while the upload is in flight, so it can be transient). `value`
is the local file path, resolved from the directory you run
ShotVerdict in; the bundled `upload-sample.txt` is throwaway
content. Adjust the route, selectors and path to your component.
The form is NOT submitted, so no record is created — but the file
really is sent to the app (Livewire stores it as a temporary
upload), exactly as a user picking it would. Use a throwaway
test file and point this at a dev/test app and database only.

## Livewire interaction recipe (v3.8.0)

`livewire-interaction.config.json` checks Livewire interaction
states beyond first paint: a modal opened with `wire:click`
(click `#open-modal`, wait for `[role=dialog]`, assert it is
visible, close with Escape) and live-search results (fill the
`wire:model.live` `#search` input, wait for `#search-results li`
after the server round-trip, assert the results are visible) —
each state is its own labelled render. Adjust the route and
selectors to your component; if results render in a plain list
without an id, point the wait at your results container. Livewire
debounces `wire:model.live` (150ms by default) and the search is
a real server request, so point this at a dev/test app and
database. The recipe never submits a form, so no record is
created; the modal button should only toggle component state.
