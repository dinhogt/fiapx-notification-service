import { Injectable } from '@nestjs/common';
import type {
  NotificationRepository,
  RecordNotificationInput,
} from '../../domain/ports/notification-repository';
import { PrismaService } from './prisma.service';

@Injectable()
export class PrismaNotificationRepository implements NotificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async hasInbox(messageId: string): Promise<boolean> {
    const row = await this.prisma.inbox.findUnique({ where: { messageId } });
    return row !== null;
  }

  async recordSent(input: RecordNotificationInput): Promise<'saved' | 'duplicate'> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const existing = await tx.inbox.findUnique({ where: { messageId: input.messageId } });
        if (existing) {
          throw new DuplicateInboxError();
        }
        await tx.inbox.create({
          data: {
            messageId: input.messageId,
            type: input.type,
          },
        });
        await tx.notification.create({
          data: {
            userId: input.userId,
            videoId: input.videoId,
            channel: 'EMAIL',
            status: 'SENT',
            providerMessageId: input.providerMessageId ?? null,
          },
        });
      });
      return 'saved';
    } catch (error: unknown) {
      if (error instanceof DuplicateInboxError) {
        return 'duplicate';
      }
      throw error;
    }
  }
}

class DuplicateInboxError extends Error {
  constructor() {
    super('duplicate inbox');
  }
}
