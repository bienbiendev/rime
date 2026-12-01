---
'rimecms': patch
---

Fixed: a link to a collection with no document picked no longer marks its form as changed when the document opens and after each save. In the panel, an emptied link holds `value: null` at once, as it does once saved.
