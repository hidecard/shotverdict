# dev.to update post — ShotVerdict v3.7.0 (draft, not posted)

Draft only — the maker approves before anything is posted.
Honest maker disclosure included in the post body.

---

Title: ShotVerdict v3.7.0: Mongolian + Tibetan script checks, Livewire upload recipe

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

New in v3.7.0:

- **Mongolian (U+1800–U+18AF) and Tibetan (U+0F00–U+0FFF)**
  join the complex-script checks: tofu/missing-glyph
  detection and line-height clipping of stacked marks now
  cover **24 complex scripts** (Myanmar, Thai, Khmer, Lao,
  Arabic, Devanagari, Bengali, Tamil, Telugu, Malayalam,
  Kannada, Gujarati, Gurmukhi, Odia, Sinhala, Hebrew,
  Armenian, Georgian, Greek, Cyrillic, Cherokee, Mongolian,
  Tibetan, Ethiopic). Clean Mongolian-only and Tibetan-only
  fixtures with embedded Noto subset fonts prove zero false
  findings across phone/desktop x light/dark. Honest note:
  traditional Mongolian is written vertically; the fixture
  renders it horizontally with generous line-height to prove
  the glyph checks stay silent — it is not a model of correct
  Mongolian layout.
- **Laravel Livewire file-upload recipe**
  (`examples/laravel/livewire-upload.config.json`): scenario
  upload action sets a throwaway test file on the `wire:model`
  file input and captures the selected and progress states as
  labelled renders. The form is never submitted; the file is
  really sent as a temporary upload, so dev/test only.

Try it: `npx shotverdict@latest check http://localhost:3000`

- GitHub: https://github.com/hidecard/shotverdict
- Docs (EN + Myanmar): https://hidecard.github.io/shotverdict/
- npm: https://www.npmjs.com/package/shotverdict

Feedback and issues very welcome — especially complex-script
fixtures from your language (Thaana and Syriac are the current
good-first-issue seeds).
