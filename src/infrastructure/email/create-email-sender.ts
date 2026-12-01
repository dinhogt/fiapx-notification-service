import type { EmailSender } from '../../domain/ports/email-sender';
import type { NotificationEnv } from '../config/env';
import { SesEmailSender } from './ses-email-sender';
import { SmtpEmailSender } from './smtp-email-sender';

export function createEmailSender(env: NotificationEnv): EmailSender {
  if (env.EMAIL_PROVIDER === 'smtp') {
    if (!env.SMTP_HOST) {
      throw new Error('SMTP_HOST is required when EMAIL_PROVIDER=smtp');
    }
    return new SmtpEmailSender(env.EMAIL_FROM, env.SMTP_HOST, env.SMTP_PORT);
  }

  return new SesEmailSender({
    from: env.EMAIL_FROM,
    region: env.AWS_REGION,
    endpoint: env.AWS_ENDPOINT,
    accessKeyId: env.AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
  });
}
