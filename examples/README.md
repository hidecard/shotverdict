# ShotVerdict examples

Copy the folder that matches your stack, adjust `baseUrl`/routes, and
run. Every config here is validated by the test suite
(`test/v21.test.mjs`): JSON parses, keys exist in
`shotverdict.config.schema.json`, and workflow pins match the current
release.

| Example | What it shows |
| --- | --- |
| [`nextjs/`](nextjs/README.md) | Next.js config + CI workflow + security headers (community-contributed) + server-action form-state recipe |
| [`laravel/`](laravel/README.md) | Laravel adapter: safe-route discovery from `routes/web.php`, CI workflow + form-state, Livewire file-upload recipes and Livewire interaction recipe |
| [`django/`](django/README.md) | Django adapter: `urls.py` source-only discovery + form-state recipe |
| [`rails/`](rails/README.md) | Rails adapter: `config/routes.rb` source-only discovery + Turbo form-state recipe |
| [`sveltekit/`](sveltekit/README.md) | SvelteKit adapter: `src/routes/+page.svelte` discovery + form-action recipe |
| [`nuxt/`](nuxt/README.md) | Nuxt adapter: `pages/*.vue` discovery + server-route form-state recipe |
| [`astro/`](astro/README.md) | Astro adapter: `src/pages` discovery + form-state recipe |
| [`remix/`](remix/README.md) | Remix/React Router adapter: `app/routes` flat-file discovery + form-state recipe |
| [`solidstart/`](solidstart/README.md) | SolidStart adapter: `src/routes` discovery + form-state recipe |
| [`qwik/`](qwik/README.md) | Qwik City adapter: `src/routes` index-file discovery + form-state recipe |
| [`angular/`](angular/README.md) | Angular adapter: Routes-array source discovery + form-state recipe |
| [`ember/`](ember/README.md) | Ember adapter: `app/router` this.route discovery + form-state recipe |
| [`phoenix/`](phoenix/README.md) | Phoenix adapter: `router.ex` source-only discovery + LiveView form-state, interaction-state and file-upload recipes |
| [`github-action/`](github-action/README.md) | Action recipes: basic gate, changed-only PRs, monorepo changed-only (one job per app), SARIF to code scanning, baseline-in-CI |
| [`mcp/`](mcp/README.md) | MCP server config for coding agents (`.mcp.json` shape) |
| [`plugin/`](plugin/README.md) | Custom-check plugin in a JavaScript config |
| [`storybook/`](storybook/README.md) | Storybook mode config + command + interaction-state recipe |
| [`flutter/`](flutter/README.md) | Flutter golden + semantics mode + semantics export recipe |
| [`showcase/`](showcase/README.md) | Intentionally broken demo page behind the docs showcase screenshots |
| [`shotverdict.config.example.json`](shotverdict.config.example.json) | Annotated JSON config |
| [`shotverdict.config.example.cjs`](shotverdict.config.example.cjs) | JavaScript config with a plugin |
| [`vite.config.example.ts`](vite.config.example.ts) | Vite plugin |

New here? Start with the basic Action recipe or
`npx shotverdict check http://localhost:3000`. Using ShotVerdict in a
real project? Add it to the [community showcase](../community/SHOWCASE.md).
Found a bug in an example? That is a great first contribution — see
[community](../community/README.md).
