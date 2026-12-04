---
'rimecms': patch
---

Fixed: in the panel, a document whose title field is a date is named by its day, `2026-11-03`, as `doc.title` is. The breadcrumb and `form.title` no longer hold a raw `Date`, they follow the day picked, and the list search finds the document by its day.
