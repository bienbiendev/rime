import { type MailContent, composeMail } from '#lib/core/plugins/mailer/compose.js';
import { describe, expect, it, vi } from 'vitest';
import { populateAPIKey } from './populate-api-key.server.js';

describe('populateAPIKey', () => {
  it('mails the key to its creator once the document exists, and puts it on the document', async () => {
    const sendMail = vi.fn<(mail: Record<string, string>) => Promise<void>>(async () => {});
    const compose = (content: MailContent) => composeMail('site.com', content);
    const result = await populateAPIKey({
      config: { slug: 'apiKeys', auth: { type: 'apiKey' } },
      event: {
        locals: { user: { email: 'u1@site.com' }, rime: { mailer: { sendMail, compose } } }
      },
      doc: { id: 'd1', name: 'Mobile app' },
      context: { apiKey: 'secret' },
      operation: 'create'
    } as never);

    const mail = sendMail.mock.calls[0][0];
    expect(mail.to).toBe('u1@site.com');
    expect(mail.text).toContain('secret');
    expect(mail.html).toContain('secret');
    expect(result.doc).toMatchObject({ id: 'd1', apiKey: 'secret' });
  });
});
