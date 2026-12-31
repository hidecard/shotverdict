# Contributing to ShotVerdict

Thanks for helping improve ShotVerdict — visual QA for AI-built apps, with annotated screenshot evidence and no baseline or cloud required.

Please read the [Code of Conduct](CODE_OF_CONDUCT.md) before participating. For questions and ideas, use [GitHub Discussions](https://github.com/hidecard/shotverdict/discussions). For bugs and concrete proposals, open an issue.

## Development setup

Requirements: Node.js 18 or newer and npm.

```bash
git clone https://github.com/hidecard/shotverdict.git
cd shotverdict
npm install
npx playwright install chromium
```

Build and test:

```bash
npm run build
npm test
```

`npm test` builds the project and runs the fixture-based test suite. Please run it before opening a pull request and include the result in the PR description.

## The test gate and the clean-fixture rule

ShotVerdict is itself a test gate, so its own tests must be trustworthy:

- Every check needs both a broken fixture that must fail (exit 1) and a clean fixture that must pass (exit 0). A check that only ever fails — or only ever passes — proves nothing.
- Clean fixtures must be genuinely clean: no hidden overflow, clipped text, low contrast, undersized tap targets, or overlaps that the check is meant to catch, in any tested viewport or color scheme. Do not weaken a check or add suppressions just to make a clean fixture pass; fix the fixture or fix the check, and explain which in your PR.
- When you add or change a check, add or update the corresponding fixtures under `fixtures/` and the expectations in `test/`, and confirm `npm test` passes.
- Keep fixtures small, self-contained, and deterministic: no network access, no external fonts or images, and no reliance on timing or animation.

## Pull request process

1. Fork the repository and create a branch from `main` with a descriptive name.
2. Keep each PR focused on one change. For larger proposals, open an issue or discussion first so we can agree on the approach.
3. Make your change, add or update fixtures and tests as described above, and run `npm test`.
4. Update the README or other docs when behavior, flags, or output change.
5. Open the PR against `main`, fill in the pull request template, and link any related issue (for example, `Closes #123`).
6. Respond to review feedback with follow-up commits; a maintainer will merge once tests pass and the change is approved.

## Reporting bugs and requesting features

Use the issue templates. Include the ShotVerdict version, the exact command you ran, your Node.js version and operating system, and — for false positives or false negatives — the smallest page or fixture that reproduces the problem, plus the annotated screenshot if you can share it.

Security vulnerabilities must not be reported in public issues; see [SECURITY.md](SECURITY.md).
