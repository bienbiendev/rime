import { Hooks } from '#lib/core/pipeline/define-hook.js';
import { getValueAtPath } from '#lib/util/object.js';
import { titleText } from '../text.js';

/**
 * Puts `title` on the document, read from whichever field `asTitle` resolved to. A field with no
 * text titles the document with its id.
 */
export const setDocumentTitle = Hooks.beforeRead(async function setDocumentTitle(args) {
  const config = args.config;
  let doc = args.doc;

  const paramSelect = args.context.params.select;
  const hasSelect = Array.isArray(paramSelect) && paramSelect.length;
  const shouldSetTitle = !doc.title && (!hasSelect || (hasSelect && paramSelect.includes('title')));

  if (shouldSetTitle) {
    const title = titleText(getValueAtPath(config.asTitle, doc)) || doc.id;
    doc = { title, ...doc };
  }

  return { ...args, doc };
});
