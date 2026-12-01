import type { EmailSender } from '../../domain/ports/email-sender';
import type { NotificationEnv } from '../config/env';
import { SmtpEmailSender } from './smtp-email-sender';

export function createEmailSender(env: NotificationEnv): EmailSender {
  if (env.EMAIL_PROVIDER === 'smtp') {
    if (!env.SMTP_HOST) {
      throw new Error('SMTP_HOST is required when EMAIL_PROVIDER=smtp');
    }
    return new SmtpEmailSender(env.EMAIL_FROM, env.SMTP_HOST, env.SMTP_PORT);
  }
  // SES adapter is delivered in F5.4; keep fail-fast wiring for homolog.
  return {
    send(): Promise<never> {
      return Promise.reject(new Error('EMAIL_PROVIDER=ses requires the SES adapter (F5.4)'));
    },
  };
}
