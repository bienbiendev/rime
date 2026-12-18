/**
 * One block of a mail's body: a string is a paragraph, `{ button, url }` a button with its url
 * written below it, `{ code }` a text in a monospace box. A `\n` in a text is a line break.
 */
export type MailBlock = string | { button: string; url: string } | { code: string };

/** What a mail says, laid out by `composeMail`. */
export type MailContent = {
  title: string;
  blocks: MailBlock[];
  /** A small line below a rule, at the bottom. */
  footer?: string;
};

/** A mail's two bodies, to spread into `sendMail`. */
export type ComposedMail = { html: string; text: string };

/** A mail as `sendMail` takes it, without its recipient. */
export type MailMessage = { subject: string; text: string; html?: string };

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

/** A text made safe to put in html: `<b>` -> `&lt;b&gt;`. */
const escape = (text: string) => text.replace(/[&<>"']/g, (char) => ENTITIES[char]);

/** An escaped text whose `\n` are line breaks. */
const lines = (text: string) => escape(text).replace(/\n/g, '<br />');

/** One row of the mail's column. Mail clients do not pass a font down a table: each cell sets it. */
const row = (style: string, content: string) =>
  `<tr><td style="font-family: ${FONT}; ${style}">${content}</td></tr>`;

const blockHtml = (block: MailBlock) => {
  if (typeof block === 'string') {
    return row('padding-top: 16px; font-size: 16px; line-height: 1.5', lines(block));
  }
  if ('button' in block) {
    const url = escape(block.url);
    const button =
      '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' +
      '<td bgcolor="#000000" style="background: #000000">' +
      `<a href="${url}" style="display: inline-block; padding: 14px 28px; font-family: ${FONT}; font-size: 15px; font-weight: 600; color: #ffffff; text-decoration: none">${escape(block.button)}</a>` +
      '</td></tr></table>';
    return (
      row('padding-top: 28px', button) +
      row(
        'padding-top: 12px; font-size: 13px; line-height: 1.5; color: #555555',
        `<a href="${url}" style="color: #555555; word-break: break-all">${url}</a>`
      )
    );
  }
  return row(
    'padding-top: 20px',
    `<div style="border: 1px solid #000000; padding: 16px; font-family: ${MONO}; font-size: 14px; line-height: 1.5; word-break: break-all">${escape(block.code)}</div>`
  );
};

const blockText = (block: MailBlock) => {
  if (typeof block === 'string') return block;
  if ('button' in block) return `${block.button}: ${block.url}`;
  return block.code;
};

/**
 * A mail in rime's layout: one centered column, black on white, the site's name on top, then the
 * title, the blocks and the footer. Every text is escaped. The plain text says the same, block by
 * block.
 *
 * ```ts
 * composeMail('example.com', {
 *   title: 'New booking',
 *   blocks: [`${guest.name} asks for ${dates}.`, { button: 'Open the booking', url }],
 *   footer: 'You get this mail because a guest booked on your site.'
 * });
 * // { html: '<!DOCTYPE html>…', text: 'example.com\n\nNew booking\n\nAnn asks for…' }
 * ```
 */
export const composeMail = (siteName: string, content: MailContent): ComposedMail => {
  const { title, blocks, footer } = content;

  const html = [
    '<!DOCTYPE html>',
    '<html>',
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    '<meta name="color-scheme" content="light" />',
    '<meta name="supported-color-schemes" content="light" />',
    `<title>${escape(title)}</title>`,
    '</head>',
    '<body style="margin: 0; padding: 0; background: #ffffff">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background: #ffffff">',
    '<tr><td align="center" style="padding: 48px 16px">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 520px; color: #000000">',
    row(
      'padding-bottom: 20px; border-bottom: 1px solid #000000; font-size: 14px; font-weight: 600; letter-spacing: 0.02em',
      escape(siteName)
    ),
    row('padding-top: 36px; font-size: 24px; line-height: 1.25; font-weight: 700', escape(title)),
    ...blocks.map(blockHtml),
    footer
      ? row(
          'padding-top: 36px',
          `<div style="border-top: 1px solid #e5e5e5; padding-top: 16px; font-size: 12px; line-height: 1.5; color: #555555">${lines(footer)}</div>`
        )
      : '',
    '</table>',
    '</td></tr>',
    '</table>',
    '</body>',
    '</html>'
  ].join('\n');

  const text = [siteName, title, ...blocks.map(blockText), ...(footer ? [footer] : [])].join(
    '\n\n'
  );

  return { html, text };
};
