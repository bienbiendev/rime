---
'rimecms': patch
---

Changed: `rime init` adds `src/routes/(rime)` to .gitignore, next to the other files rime generates. A project that already commits the folder runs `git rm -r --cached "src/routes/(rime)"` once.
