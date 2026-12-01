import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { UpsertUserContactUseCase } from '../../application/upsert-user-contact.use-case';
import { PrismaUserContactRepository } from './prisma-user-contact.repository';
import { PrismaService } from './prisma.service';

const databaseUrl =
  process.env.DATABASE_URL ??
  'postgresql://notification_svc:change-me@localhost:5432/fiapx?schema=notification&connection_limit=3&sslmode=disable';

function registeredEnvelope(input: {
  messageId: string;
  userId: string;
  email: string;
  name: string;
}) {
  return {
    messageId: input.messageId,
    type: 'user.registered',
    version: 1,
    occurredAt: '2026-12-01T12:00:00.000Z',
    correlationId: randomUUID(),
    causationId: null,
    traceparent: '00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbb-01',
    source: 'auth-service',
    payload: {
      userId: input.userId,
      email: input.email,
      name: input.name,
      registeredAt: '2026-12-01T12:00:00.000Z',
    },
  };
}

describe('PrismaUserContactRepository (integration)', () => {
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const repo = new PrismaUserContactRepository(prisma as unknown as PrismaService);
  const useCase = new UpsertUserContactUseCase(repo);

  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await prisma.inbox.deleteMany();
    await prisma.userContact.deleteMany();
  });

  it('upserts user_contacts and records inbox (D18)', async () => {
    const userId = randomUUID();
    const messageId = randomUUID();

    await expect(
      useCase.execute(
        registeredEnvelope({
          messageId,
          userId,
          email: 'ada@example.com',
          name: 'Ada Lovelace',
        }),
      ),
    ).resolves.toBe('applied');

    const contact = await repo.findByUserId(userId);
    expect(contact).toEqual({
      userId,
      email: 'ada@example.com',
      name: 'Ada Lovelace',
    });

    const inbox = await prisma.inbox.findUnique({ where: { messageId } });
    expect(inbox?.type).toBe('user.registered');
  });

  it('is idempotent on the same messageId and updates on a new message', async () => {
    const userId = randomUUID();
    const firstMessageId = randomUUID();
    const secondMessageId = randomUUID();

    await useCase.execute(
      registeredEnvelope({
        messageId: firstMessageId,
        userId,
        email: 'old@example.com',
        name: 'Old Name',
      }),
    );
    await expect(
      useCase.execute(
        registeredEnvelope({
          messageId: firstMessageId,
          userId,
          email: 'old@example.com',
          name: 'Old Name',
        }),
      ),
    ).resolves.toBe('duplicate');

    await expect(
      useCase.execute(
        registeredEnvelope({
          messageId: secondMessageId,
          userId,
          email: 'new@example.com',
          name: 'New Name',
        }),
      ),
    ).resolves.toBe('applied');

    await expect(repo.findByUserId(userId)).resolves.toEqual({
      userId,
      email: 'new@example.com',
      name: 'New Name',
    });
    await expect(prisma.inbox.count()).resolves.toBe(2);
  });
});
