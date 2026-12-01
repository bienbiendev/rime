---
'rimecms': minor
---

Added: `group().render()` makes the group a piece of focus mode, with its fields in the inspector; in the form the group is a card that shows its values and opens it. The render gets `GroupRenderProps`, exported from `rimecms/types`, and places the group's blocks lists by name, as a block's render does: a group that holds `blocks('columns', […])` draws it with `children('columns')`. Only a group placed in the document or in a tab is drawn: deeper, in a block, another group or a tree item, its render is not used, and the console says so once, with the document type and the place in the config, `pages: group at plain.quote.source`.
