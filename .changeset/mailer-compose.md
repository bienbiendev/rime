---
'rimecms': patch
---

Added: `rime.mailer.compose({ title, blocks, footer })` lays a mail out the way rime's own mails are, one centered column, black on white, with the site's name on top, and answers its `html` and `text` to spread into `sendMail`. A string block is a paragraph, `{ button, url }` a button with its url written below, `{ code }` a monospace box. Every text is escaped.
