# ShotVerdict with Storybook

Check every story iframe (phone + desktop, light + dark) instead of
routes:

```bash
npx storybook dev -p 6006        # your Storybook, already running
npx shotverdict check --storybook http://localhost:6006 --max-stories 50
```

Stories are discovered from `index.json` (Storybook 7+;
`stories.json` fallback for v6). Interactive scenarios from the
config (`click`/`hover`/`fill`/…) apply per story in extra labelled
renders — see `shotverdict.config.json` here for a menu-open
scenario shape; adjust selectors to your components. In CI use the
Action input `storybook: http://localhost:6006`.

Interaction-state recipe: `interaction-states.config.json` opens a
menu (`#menu-button` -> `[role=menu]`) and a dialog
(`#open-dialog` -> `[role=dialog]`, then Escape) as labelled
renders, waiting for each state before asserting it visible —
adjust the selectors to your components. It never submits a form.
