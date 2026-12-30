---
'rimecms': patch
---

Fixed: `rime build` copies the project's `pnpm-workspace.yaml` into `./app`, so the install there follows the same pnpm settings as the project. Without it, pnpm 11 refused the install in `./app` with `ERR_PNPM_IGNORED_BUILDS`.
