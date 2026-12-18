---
'rimecms': patch
---

Added: `$auth.resetPasswordMail({ user, url, compose })` gives the subject, text and html of the password reset mail, for staff and for every password auth collection. It may be async, and `user.type` names the user's collection. `$auth.plugins` is optional, so a config can give the mail alone.
