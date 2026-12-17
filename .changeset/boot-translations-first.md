---
'rimecms': patch
---

Fixed: `dev` and `rime generate` no longer print `Namespace fields not loaded` on start when a rich text has a paragraph, list, heading, quote or rule feature. The panel translations load first, before the config check and codegen.
