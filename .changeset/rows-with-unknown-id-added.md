---
'rimecms': patch
---

Fixed: a block or a tree item sent with an id the document does not hold is added as a new row, under a new id. Creating a document from the data of another one, as an import or a copy script does, left out its blocks and tree items without an error.
