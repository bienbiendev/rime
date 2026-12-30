---
'rimecms': patch
---

Fixed: a new install or an update no longer takes `@lucide/svelte` 1.97.0, a version that cannot be imported. rimecms now asks for a version below 1.97.0, and `rime init` installs `~1.96.0`. A project that already holds 1.97.0 sets `@lucide/svelte` back to `~1.96.0` in its own `package.json`.
