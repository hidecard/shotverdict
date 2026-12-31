// Example JavaScript config with a custom-check plugin.
// Copy to shotverdict.config.cjs in your project root (the CLI and
// MCP server pick it up when no shotverdict.config.json exists).
// Plugins are functions, so they cannot live in the JSON config.
module.exports = {
  baseUrl: 'http://localhost:3000',
  routes: ['/', '/pricing'],
  plugins: [
    {
      name: 'no-lorem-ipsum', // becomes the check id
      label: 'Placeholder copy',
      description: 'Placeholder lorem ipsum copy must not ship.',
      severity: 'error',
      async check(ctx) {
        const hits = await ctx.page.evaluate(() =>
          [...document.querySelectorAll('p, h1, h2')]
            .filter((el) => /lorem ipsum/i.test(el.textContent || ''))
            .map((el) => el.tagName.toLowerCase())
        );
        return hits.map((selector) => ({
          selector,
          message: 'Placeholder lorem ipsum copy is still on the page.',
          measured: { viewport: ctx.viewport.name, theme: ctx.theme },
          fixHint: 'Replace it with real copy before shipping.',
        }));
      },
    },
  ],
};
