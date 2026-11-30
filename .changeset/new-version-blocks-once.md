---
'rimecms': patch
---

Fixed: a save that creates a new version stored each new block and tree item twice, and changed the version it was created from: that version lost the blocks the save left out, and took the edits of the ones it kept. A new version is now a copy of the version it starts from, saved like any other update, and a save that fails leaves no new version behind. A read now logs a warning when two blocks or tree items sit at the same position. To find them in a store written before this fix, group a block or tree table by `owner_id, path, locale, position` and keep the groups with more than one row.
