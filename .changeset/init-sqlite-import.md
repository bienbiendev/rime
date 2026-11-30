---
'rimecms': patch
---

Fixed: `rime init` writes `import { adapterSqlite } from 'rimecms/adapter-sqlite'` in the new config, instead of `from './'`, which stopped the first `generate` with "Failed to load url ./".
