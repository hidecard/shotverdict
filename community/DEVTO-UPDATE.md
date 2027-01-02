# dev.to update post — ShotVerdict v3.8.0 (draft, not posted)

Draft only — the maker approves before anything is posted.
Honest maker disclosure included in the post body.

---

Title: ShotVerdict v3.8.0: Thaana + Syriac script checks, Livewire interaction recipe

Tags: opensource, testing, webdev, i18n

Hi dev.to — maker here (I build ShotVerdict; this is my own
project, so read it as a maker update, not an independent
review).

ShotVerdict is a visual QA tool for AI-built apps: one command
renders each route at phone + desktop sizes, in light + dark,
runs 28 deterministic checks (overflow, clipped text, contrast,
tap targets, focus visibility, reduced motion, broken images,
console errors, passive security headers, and more), and
reports every finding with an annotated screenshot crop and a
suggested fix. No cloud, no API key, no account — screenshots
never leave your machine.

New in v3.8.0:

- **Thaana (U+0780–U+07BF) and Syriac (U+0700–U+074F plus
  supplement)** join the complex-script checks: tofu/missing-
  glyph detection and line-height clipping of vowel marks now
  cover **26 complex scripts**. Clean Thaana-only (Dhivehi) and
  Syriac-only RTL fixtures with embedded Noto subset fonts
  prove zero false findings across phone/desktop x light/dark.
- **Laravel Livewire interaction recipe**
  (`examples/laravel/livewire-interaction.config.json`): modal
  open and live-search results states as labelled renders. The
  form is never submitted; live search is a real server
  round-trip, so dev/test only.

Try it: `npx shotverdict@latest check http://localhost:3000`

- GitHub: https://github.com/hidecard/shotverdict
- Docs (EN + Myanmar): https://hidecard.github.io/shotverdict/
- npm: https://www.npmjs.com/package/shotverdict

Feedback and issues very welcome — especially complex-script
fixtures from your language (Nko and Samaritan are the current
good-first-issue seeds).
