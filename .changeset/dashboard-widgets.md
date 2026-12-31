---
'rimecms': patch
---

Added: `panel.components.widgets` takes the widgets the dashboard shows, each as `{ component, placement }`. `placement` is `'top-left'` (the default), `'top-right'`, `'bottom-left'` or `'bottom-right'`: left is the column of the collections, right the column of the areas. A plugin appends its own in `configure`, and `DashboardCard` from `rimecms/panel` gives a widget the look of the other cards.
