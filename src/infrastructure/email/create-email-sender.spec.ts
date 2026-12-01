import { createEmailSender } from './create-email-sender';
import type { NotificationEnv } from '../config/env';

function env(overrides: Partial<NotificationEnv> = {}): NotificationEnv {
  return {
    EMAIL_PROVIDER: 'smtp',
    EMAIL_FROM: 'noreply@example.com',
    SMTP_HOST: 'localhost',
    SMTP_PORT: 1025,
    ...overrides,
  } as NotificationEnv;
}

describe('createEmailSender', () => {
  it('builds SMTP sender when provider is smtp', () => {
    const sender = createEmailSender(env());
    expect(sender).toBeDefined();
    expect(typeof sender.send).toBe('function');
  });

  it('requires SMTP_HOST for smtp', () => {
    expect(() => createEmailSender(env({ SMTP_HOST: undefined }))).toThrow(/SMTP_HOST/);
  });

  it('rejects send for ses until F5.4', async () => {
    const sender = createEmailSender(env({ EMAIL_PROVIDER: 'ses' }));
    await expect(sender.send({ to: 'a@b.com', subject: 's', textBody: 'b' })).rejects.toThrow(
      /SES adapter/,
    );
  });
});
