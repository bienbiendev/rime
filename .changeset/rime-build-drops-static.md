---
'rimecms': minor
---

Breaking Change: `rime build` no longer takes `-s` (`--with-static`), and the `app/index.js` it writes no longer serves `app/static`. `static/` is part of the build, and the uploads are in `storage/`, which `-w` copies. Remove `-s` from a deploy command: `rime build -s` now stops on an unknown option. A file added to `app/static` on the server is no longer served: add it to `static/` and build again. `app/index.js` no longer imports `serve-static`, so the printed install line is `npm install sharp`, and an app can uninstall `serve-static` after its next `rime build`. `app/index.js` stays the server to run: it gives SvelteKit the origin of `SITE_URL`, which `build/index.js` alone does not read.
