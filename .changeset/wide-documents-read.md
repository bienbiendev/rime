---
'rimecms': patch
---

Fixed: a versioned document, a block, a tree item or the localized fields of a document can hold more than about 60 fields. Every read of such a document answered 500, and so did its creation, with `too many arguments on function json_object`.
