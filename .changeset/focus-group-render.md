---
'rimecms': minor
---

Added: `group().render()` makes the group a piece of focus mode, with its fields in the inspector; in the form the group is a card that shows its values and opens it. The render gets `GroupRenderProps`, exported from `rimecms/types`, and places the group's blocks lists with `children('columns')`, as a block's render does. Only a group placed in the document or in a tab is drawn: deeper, in a block, another group or a tree item, its render is not used, and the console says so.
