---
'rimecms': patch
---

Added: on a localized config, every document answers `_translations`, the locales it is written in, in the config's order: `['fr', 'en']`. It is the same whatever locale the document is read in. A locale counts when the document holds a value in it: a localized field, a row of a localized blocks, tree or relation field, or a localized field of a block or tree item. A document with nothing localized written answers the default locale alone. With versions, it is the list of the version read. Under a `select`, it is answered only when the `select` names it. A sitemap or a language switcher can leave out the locales a document was never written in.
