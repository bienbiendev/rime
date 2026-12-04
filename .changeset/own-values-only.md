---
'rimecms': minor
---

Breaking Change: the read option `localeFallback: false` is now `ownValuesOnly: true`, on `find`, `findById`, `findByIds` and an area's `find`. It reads what the document wrote in the locale and nothing else, as before. A call that passed `localeFallback: false` passes `ownValuesOnly: true`; a call that passed `localeFallback: true` drops the option. A `beforeRead` hook reads it as `context.params.ownValuesOnly`, so a hook that fills a value the document does not hold can leave the document as it is. A database adapter gets `ownValuesOnly` in place of `localeFallback` in `find`, `findMany` and `transform.rows`.
