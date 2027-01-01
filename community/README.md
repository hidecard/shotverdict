# ShotVerdict community

ShotVerdict grows through real use: a bug report with evidence, an
example for your stack, a docs fix, a showcase entry. No fake stars,
no fake users — if it helped you, say so where you already talk
about your work, and disclose that you use it.

## Ways to help (smallest first)

1. **Report what broke.** Run ShotVerdict on your app; if a finding
   is wrong or missing, open an issue with the route, viewport,
   theme, selector and measured values from `evidence.json`
   (redact secrets — ShotVerdict already redacts secret URLs).
2. **Fix an example.** Every folder in [`examples/`](../examples/README.md)
   is copy-paste material; a broken command there is a perfect
   first PR.
3. **Add your stack.** A new example folder (README + config +
   optional workflow) following `examples/laravel/` — the test
   suite validates configs and workflow pins automatically.
4. **Review the Myanmar docs.** Native-speaker review of the MM
   documentation is an open good-first-issue (#12).
5. **Add a check or adapter.** See the plugin API
   (`examples/plugin/`) for custom checks without forking; framework
   adapters are source-only route discovery — never execute the
   app's code to list routes.
6. **Show your project.** Add it to [`SHOWCASE.md`](SHOWCASE.md).

Seeded starter tasks live in
[`GOOD-FIRST-ISSUES.md`](GOOD-FIRST-ISSUES.md) — maintainers turn
them into labelled issues; claim one in a Discussion first if no
issue exists yet.

## Share it (honest templates)

Maker/user disclosure matters: say you built it or use it, link the
repo, show a real report — never invented numbers.

> I use ShotVerdict to gate UI changes from my AI coding agent:
> phone + desktop, light + dark, 27 deterministic checks (overflow,
> contrast, tap targets, tofu glyphs, security headers) with
> annotated screenshot evidence. No cloud, no API key.
> `npx shotverdict check http://localhost:3000`
> https://github.com/hidecard/shotverdict

Badge for your README once your CI gate is green:

```markdown
[![ShotVerdict](https://img.shields.io/badge/visual%20QA-ShotVerdict-0a6b4a)](https://github.com/hidecard/shotverdict)
```

## Links

- Docs (EN): https://hidecard.github.io/shotverdict/ · မြန်မာ: https://hidecard.github.io/shotverdict/mm/
- npm: https://www.npmjs.com/package/shotverdict
- GitHub Marketplace Action: https://github.com/marketplace/actions/shotverdict
- VS Code extension: https://marketplace.visualstudio.com/items?itemName=ArkarYan.shotverdict
- Discussions: https://github.com/hidecard/shotverdict/discussions
- Issues: https://github.com/hidecard/shotverdict/issues

Replies stay in the thread where the conversation started. Be kind,
show evidence, assume good faith.
