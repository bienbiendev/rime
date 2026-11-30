---
'rimecms': patch
---

Changed: saving a new version runs the update hooks only, no longer the `beforeCreate` and `afterCreate` hooks of the collection, and a field's `$beforeSave` hooks run on the values the save sends, as on any update. The other locales of the new version are copied as stored, so a block the save keeps keeps its translations. An image size added to `upload.imageSizes` after a file was uploaded is no longer generated when a new version of its document is saved.
