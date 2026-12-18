import { describe, expect, it } from 'vitest';
import { composeMail } from './compose.js';

describe('composeMail', () => {
  const mail = composeMail('example.com', {
    title: 'New booking',
    blocks: [
      'Ann <ann@site.com> asks\nfor May',
      { button: 'Open the booking', url: 'https://example.com/b?id=1&x=2' },
      { code: 'AB-12' }
    ],
    footer: 'You get this mail because a guest booked.'
  });

  it('escapes every text and breaks a line on \\n', () => {
    expect(mail.html).toContain('Ann &lt;ann@site.com&gt; asks<br />for May');
    expect(mail.html).not.toContain('<ann@site.com>');
  });

  it('writes a button, then its url below it', () => {
    expect(mail.html).toContain('href="https://example.com/b?id=1&amp;x=2"');
    expect(mail.html).toContain('>Open the booking</a>');
    expect(mail.html.match(/href="https:\/\/example\.com\/b\?id=1&amp;x=2"/g)).toHaveLength(2);
  });

  it('puts the site name, title, code and footer in the html', () => {
    for (const text of ['example.com', 'New booking', 'AB-12', 'a guest booked']) {
      expect(mail.html).toContain(text);
    }
  });

  it('says the same in plain text, one block per paragraph', () => {
    expect(mail.text).toBe(
      [
        'example.com',
        'New booking',
        'Ann <ann@site.com> asks\nfor May',
        'Open the booking: https://example.com/b?id=1&x=2',
        'AB-12',
        'You get this mail because a guest booked.'
      ].join('\n\n')
    );
  });

  it('leaves the footer out when there is none', () => {
    const bare = composeMail('example.com', { title: 'Hi', blocks: ['Hello'] });
    expect(bare.text).toBe('example.com\n\nHi\n\nHello');
    expect(bare.html).not.toContain('border-top');
  });
});
