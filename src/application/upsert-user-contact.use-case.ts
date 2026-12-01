import { safeParseMessage } from '@dinhogt/fiapx-contracts';
import type { UserContactRepository } from '../domain/ports/user-contact-repository';

export type UpsertUserContactResult = 'applied' | 'duplicate' | 'invalid_message';

/**
 * Consumes `user.registered` (D18 / ADR-012): upsert contact replica with inbox idempotency.
 */
export class UpsertUserContactUseCase {
  constructor(private readonly contacts: UserContactRepository) {}

  async execute(rawBody: unknown): Promise<UpsertUserContactResult> {
    const parsed = safeParseMessage(rawBody);
    if (!parsed.success) {
      return 'invalid_message';
    }
    const message = parsed.data;
    if (message.type !== 'user.registered') {
      return 'invalid_message';
    }

    const recorded = await this.contacts.upsertWithInbox({
      contact: {
        userId: message.payload.userId,
        email: message.payload.email,
        name: message.payload.name,
      },
      inbox: {
        messageId: message.messageId,
        type: message.type,
      },
    });

    return recorded === 'duplicate' ? 'duplicate' : 'applied';
  }
}
