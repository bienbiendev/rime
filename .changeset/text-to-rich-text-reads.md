---
'rimecms': patch
---

Fixed: a field changed from `text` to `richText` keeps its documents readable. A stored plain string reads as it is, and the editor opens it as a paragraph. Every read of such a document answered 500, the list included, and so did its deletion.
