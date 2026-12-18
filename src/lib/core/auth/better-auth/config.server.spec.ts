import i18n from '#lib/core/i18n/index.js';
import enMail from '#lib/core/i18n/en/mail.js';
import { composeMail } from '#lib/core/plugins/mailer/compose.js';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { describe, expect, it, vi } from 'vitest';
import { getBaseAuthConfig } from './config.server.js';

vi.mock('$app/env', () => ({ dev: true }));
vi.mock('$app/env/private', () => ({
  BETTER_AUTH_SECRET: 'a-secret-long-enough-for-better-auth-0'
}));
vi.mock('$app/env/public', () => ({ SITE_URL: 'http://localhost:5173' }));

/** better-auth as rime configures it, over an in-memory store holding one user, `u1`. */
const createAuth = () => {
  const db: Record<string, any[]> = {
    authUsers: [
      {
        id: 'u1',
        name: 'Ann',
        email: 'ann@site.com',
        emailVerified: true,
        type: 'staff',
        role: 'admin',
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ],
    authSessions: [],
    authAccounts: [],
    authVerifications: [],
    apikey: []
  };
  const config = {
    raw: { collections: [{ slug: 'apps', auth: { type: 'apiKey' } }], $trustedOrigins: [] }
  };
  const options = getBaseAuthConfig({ mailer: undefined, config: config as never });
  return betterAuth({ ...options, database: memoryAdapter(db) });
};

describe('the api-key plugin', () => {
  it('verifies a key on every request, with no daily quota', async () => {
    const auth = createAuth();
    const created = await auth.api.createApiKey({ body: { userId: 'u1' } });

    const answers = [];
    for (let i = 0; i < 12; i++) {
      answers.push((await auth.api.verifyApiKey({ body: { key: created.key } })).valid);
    }

    expect(answers).toEqual(Array(12).fill(true));
  });
});

describe('the password reset mail', () => {
  const user = { id: 'u1', email: 'ann@site.com', name: 'Ann', type: 'users' };
  const url = 'https://site.com/api/auth/reset-password/t1?callbackURL=%2Freset';

  /** Sends the reset mail of `raw`, and answers what the mailer got. */
  const sendReset = async (raw: Record<string, unknown>) => {
    const sendMail = vi.fn();
    const mailer = { sendMail, compose: (content: any) => composeMail('site.com', content) };
    const options = getBaseAuthConfig({ mailer: mailer as never, config: { raw } as never });
    await options.emailAndPassword.sendResetPassword({ user, url });
    return sendMail.mock.calls[0][0];
  };

  it('sends rime’s own mail, in the panel language, with a button to the link', async () => {
    i18n.init({ mail: enMail });
    const mail = await sendReset({});

    expect(mail.to).toBe('ann@site.com');
    expect(mail.subject).toBe('Reset your password');
    expect(mail.text).toContain(`Choose a new password: ${url}`);
    expect(mail.html).toContain('>Choose a new password</a>');
  });

  it('sends the project’s mail, from the user, the link and compose', async () => {
    const mail = await sendReset({
      $auth: {
        resetPasswordMail: async ({ user, url, compose }: any) => ({
          subject: 'Réinitialisez votre mot de passe',
          ...compose({ title: `Bonjour ${user.name}`, blocks: [{ button: 'Choisir', url }] })
        })
      }
    });

    expect(mail.to).toBe('ann@site.com');
    expect(mail.subject).toBe('Réinitialisez votre mot de passe');
    expect(mail.text).toBe(`site.com\n\nBonjour Ann\n\nChoisir: ${url}`);
  });
});
