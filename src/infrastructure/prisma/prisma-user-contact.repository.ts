import { Injectable } from '@nestjs/common';
import type {
  InboxRecord,
  UserContactRecord,
  UserContactRepository,
} from '../../domain/ports/user-contact-repository';
import { PrismaService } from './prisma.service';

@Injectable()
export class PrismaUserContactRepository implements UserContactRepository {
  constructor(private readonly prisma: PrismaService) {}

  async upsertWithInbox(input: {
    contact: UserContactRecord;
    inbox: InboxRecord;
  }): Promise<'saved' | 'duplicate'> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const existing = await tx.inbox.findUnique({
          where: { messageId: input.inbox.messageId },
        });
        if (existing) {
          throw new DuplicateInboxError();
        }
        await tx.inbox.create({
          data: {
            messageId: input.inbox.messageId,
            type: input.inbox.type,
          },
        });
        await tx.userContact.upsert({
          where: { userId: input.contact.userId },
          create: {
            userId: input.contact.userId,
            email: input.contact.email,
            name: input.contact.name,
          },
          update: {
            email: input.contact.email,
            name: input.contact.name,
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

  async findByUserId(userId: string): Promise<UserContactRecord | null> {
    const row = await this.prisma.userContact.findUnique({ where: { userId } });
    if (!row) {
      return null;
    }
    return { userId: row.userId, email: row.email, name: row.name };
  }
}

class DuplicateInboxError extends Error {
  constructor() {
    super('duplicate inbox');
  }
}
