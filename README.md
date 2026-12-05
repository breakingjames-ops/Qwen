# Qwen

This repository holds a public dashboard sandbox that uses fictional data. The application and its tests are available together in [the consolidated review candidate](https://github.com/breakingjames-ops/Qwen/pull/9), including the history and keyboard changes and the Windows checker fix.

From a clone, these commands open the integration candidate and run its checks.

```sh
git fetch origin review/verified-dashboard-stack-20261205
git switch --detach FETCH_HEAD
npm test
npm run check
```

The browser demo is in `demo/index.html`. The consolidated draft records the hosted browser check and offline test results.
