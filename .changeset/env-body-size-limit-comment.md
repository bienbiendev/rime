---
'rimecms': patch
---

Changed: the production `.env` that `rime env` and `rime build -e` write carries the note on `BODY_SIZE_LIMIT` on its own line, so a loader that keeps inline comments reads `10485760` and not the note with it.
