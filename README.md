# Qwen

This repository holds a public dashboard sandbox that uses fictional data. The default branch contains this guide. The application and its tests are on [the integration branch in PR #5](https://github.com/breakingjames-ops/Qwen/pull/5). [PR #6](https://github.com/breakingjames-ops/Qwen/pull/6) builds on that branch with history and keyboard-navigation fixes. Each pull request shows its current status and base.

To inspect the integration candidate from a clone, run:

```sh
git fetch origin review/qwen-batches-1-3-integrated
git switch --detach FETCH_HEAD
npm test
npm run check
```

The browser demo is in `demo/index.html`. Its entry point, test commands and fixtures belong to the candidate checkout.
