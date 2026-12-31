# ShotVerdict with Flutter goldens

No browser needed: ShotVerdict checks golden-test PNGs plus the
semantics tree export (`<name>.semantics.json` beside each PNG) for
tap targets, tappable overlap, missing labels, estimated text
overflow and blank/near-blank goldens.

```bash
flutter test --update-goldens    # your goldens + semantics export
npx shotverdict flutter test/goldens
```

Same report, evidence, baseline, SARIF and exit codes as web mode;
in CI use the Action input `flutter-dir: test/goldens`. Honest
limits: contrast, tofu-glyph and line-clipping do not run in
Flutter mode (no colours/fonts in the semantics export), and the
Dart exporter snippet in the main README has not been run against a
real Flutter SDK by this project — the PNG/JSON format is what the
test suite covers. A real-SDK verification PR is very welcome.
