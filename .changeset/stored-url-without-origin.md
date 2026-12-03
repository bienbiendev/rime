---
'rimecms': minor
---

Breaking Change: a page's url is stored without its origin (`/en/about`), so a database moved to another host, or an app whose `SITE_URL` changes, answers every `url` and every document link on the current `SITE_URL`. Nothing changes in the API: `doc.url` is the full url, and `where[url][equals]=https://site.com/en/about` finds the page. A database filled by an earlier version holds full urls, which are now read with the host twice: run one statement per `__$paths` table, `UPDATE "pages__$paths" SET url = substr(url, instr(substr(url, 9), '/') + 8) WHERE url LIKE 'http%';`. The origin of a `$url` answer is no longer kept: a `$url` that answered another host is read on `SITE_URL`. A database adapter gets the url without its origin in `setUrls` and answers it so in a `PathRow`; it puts `SITE_URL` in front of a document's `url` and drops the origin from the value of a `url` filter.
