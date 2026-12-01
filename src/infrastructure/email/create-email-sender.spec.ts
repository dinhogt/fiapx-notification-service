import { createEmailSender } from './create-email-sender';
import { SesEmailSender } from './ses-email-sender';
import { SmtpEmailSender } from './smtp-email-sender';
import type { NotificationEnv } from '../config/env';

function env(overrides: Partial<NotificationEnv> = {}): NotificationEnv {
  return {
    EMAIL_PROVIDER: 'smtp',
    EMAIL_FROM: 'noreply@example.com',
    SMTP_HOST: 'localhost',
    SMTP_PORT: 1025,
    AWS_REGION: 'us-east-1',
    AWS_ENDPOINT: 'http://localhost:4566',
    AWS_ACCESS_KEY_ID: 'test',
    AWS_SECRET_ACCESS_KEY: 'test',
    ...overrides,
  } as NotificationEnv;
}

describe('createEmailSender', () => {
  it('builds SMTP sender when provider is smtp', () => {
    const sender = createEmailSender(env());
    expect(sender).toBeInstanceOf(SmtpEmailSender);
  });

  it('requires SMTP_HOST for smtp', () => {
    expect(() => createEmailSender(env({ SMTP_HOST: undefined }))).toThrow(/SMTP_HOST/);
  });

  it('builds SES sender when provider is ses (ADR-012)', () => {
    const sender = createEmailSender(env({ EMAIL_PROVIDER: 'ses' }));
    expect(sender).toBeInstanceOf(SesEmailSender);
  });
});
