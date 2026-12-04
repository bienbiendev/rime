---
'rimecms': patch
---

Added: on a localized config, a document read in a locale answers `_translations`, the locales it has been saved in, in the config's order: `['fr', 'en']`. It is the same whatever locale the document is read in. A locale enters the list at the first save in it that sends one of the document's own localized fields. A localized blocks, tree or relation field does not count, nor does a field of a block or tree item. A document saved in none answers the default locale alone. With versions, it is the list of the version read. Under a `select`, it is answered only when the `select` names it. A sitemap or a language switcher can leave out the locales a document was never written in. A database adapter answers it from `find` and `findMany`, and `transform.rows` puts it on `base`.
