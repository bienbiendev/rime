---
'rimecms': patch
---

Fixed: `event.locals.rime` types each plugin under its own name, whatever else the config's `plugins` list holds. With two plugins, `rime.seo.head(doc)` compiles without a cast, a plugin without `actions` reads `{}`, and an empty `plugins` list leaves `cache` and `sse` instead of typing the whole of `rime` as `never`.
