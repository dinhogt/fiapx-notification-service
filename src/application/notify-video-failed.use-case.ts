import { safeParseMessage } from '@dinhogt/fiapx-contracts';
import { ContactNotFoundError } from '../domain/contact-not-found.error';
import type { EmailSender } from '../domain/ports/email-sender';
import type { NotificationRepository } from '../domain/ports/notification-repository';
import type { UserContactRepository } from '../domain/ports/user-contact-repository';
import { buildFailureEmail } from './failure-email-template';

export type NotifyVideoFailedResult = 'applied' | 'duplicate' | 'invalid_message';

/**
 * Consumes `video.failed` (ADR-012): inbox → contact (retry if missing) → e-mail → audit.
 */
export class NotifyVideoFailedUseCase {
  constructor(
    private readonly contacts: UserContactRepository,
    private readonly notifications: NotificationRepository,
    private readonly emailSender: EmailSender,
  ) {}

  async execute(rawBody: unknown): Promise<NotifyVideoFailedResult> {
    const parsed = safeParseMessage(rawBody);
    if (!parsed.success) {
      return 'invalid_message';
    }
    const message = parsed.data;
    if (message.type !== 'video.failed') {
      return 'invalid_message';
    }

    if (await this.notifications.hasInbox(message.messageId)) {
      return 'duplicate';
    }

    const contact = await this.contacts.findByUserId(message.payload.userId);
    if (!contact) {
      throw new ContactNotFoundError(message.payload.userId);
    }

    const email = buildFailureEmail({
      recipientName: contact.name,
      fileName: message.payload.fileName,
      failureMessage: message.payload.failureMessage,
      failedAt: message.payload.failedAt,
    });

    const sent = await this.emailSender.send({
      to: contact.email,
      subject: email.subject,
      textBody: email.textBody,
    });

    const recorded = await this.notifications.recordSent({
      messageId: message.messageId,
      type: message.type,
      userId: message.payload.userId,
      videoId: message.payload.videoId,
      providerMessageId: sent.providerMessageId ?? null,
    });

    return recorded === 'duplicate' ? 'duplicate' : 'applied';
  }
}
