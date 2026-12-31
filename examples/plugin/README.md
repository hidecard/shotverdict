# Custom-check plugin example

Plugins are functions, so they live in a JavaScript config. Copy
[`shotverdict.config.cjs`](shotverdict.config.cjs) to your project
root (the CLI and MCP server pick it up when no
`shotverdict.config.json` exists) and adapt the check.

The example flags placeholder lorem-ipsum copy. Plugin findings flow
through severity overrides, ignore rules, baseline, SARIF and the
report like built-in checks; a throwing plugin marks the render
INCOMPLETE, never clean. Keep plugin state concurrency-safe —
plugins may run concurrently under `--render-workers`.
