---
'rimecms': patch
---

Fixed: a blocks list inside a tab of a block shows in focus mode, and "Open the editor" on a list inside a group of a block opens that list, not an empty stage. A render places a list that sits in a tab with the tab's name, `children('more.cards')`. A list hidden by its condition, or that the user may not read, is left out of the stage and the layers.
