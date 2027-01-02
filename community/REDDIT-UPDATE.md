# Reddit update post — ShotVerdict v3.8.0 (draft, not posted)

Draft only — the maker approves before anything is posted, and
only to a subreddit whose rules allow maker updates. Honest
maker disclosure included in the post body.

---

Title: ShotVerdict v3.8.0 — visual QA for AI-built apps, now checking Thaana + Syriac text (26 complex scripts)

Hi all — maker here, posting about my own open-source project
(so this is a maker update, not an independent review).

ShotVerdict renders your web app at phone + desktop sizes, in
light + dark, and runs 28 checks per page: layout overflow,
clipped text, contrast, tap targets, tofu glyphs and
line-clipping for complex scripts, focus visibility, reduced
motion, plus passive security checks (headers, mixed content,
insecure forms — passive only, not a pentest). Every finding
ships an annotated screenshot crop and a suggested fix. One
command, no cloud, no API key:

`npx shotverdict@latest check http://localhost:3000`

New in v3.8.0:

- Thaana (U+0780–U+07BF, Dhivehi) and Syriac (U+0700–U+074F
  plus supplement) tofu/line-clipping coverage with clean RTL
  fixtures — 26 complex scripts total.
- Laravel Livewire interaction recipe: modal open and
  live-search results states as labelled renders, form never
  submitted (dev/test only).

Links:

- GitHub: https://github.com/hidecard/shotverdict
- Docs (EN + Myanmar): https://hidecard.github.io/shotverdict/
- npm: https://www.npmjs.com/package/shotverdict

Feedback and issues welcome — especially complex-script
fixtures from your language.
