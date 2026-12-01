import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import {
  ensureNotificationIntegrationInfra,
  type NotificationIntegrationInfra,
} from '../../../test/helpers/integration-infra';
import { NotifyVideoFailedUseCase } from '../../application/notify-video-failed.use-case';
import { UpsertUserContactUseCase } from '../../application/upsert-user-contact.use-case';
import { SmtpEmailSender } from '../email/smtp-email-sender';
import { PrismaNotificationRepository } from './prisma-notification.repository';
import { PrismaUserContactRepository } from './prisma-user-contact.repository';
import { PrismaService } from './prisma.service';

function failedEnvelope(input: {
  messageId: string;
  userId: string;
  videoId: string;
  fileName: string;
}) {
  return {
    messageId: input.messageId,
    type: 'video.failed',
    version: 1,
    occurredAt: '2026-12-01T12:00:00.000Z',
    correlationId: randomUUID(),
    causationId: null,
    traceparent: '00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbb-01',
    source: 'video-worker',
    payload: {
      videoId: input.videoId,
      userId: input.userId,
      fileName: input.fileName,
      failureCode: 'INVALID_VIDEO',
      failureMessage: 'Vídeo sem stream de vídeo válido.',
      attempts: 1,
      failedAt: '2026-12-01T12:00:00.000Z',
    },
  };
}

function registeredEnvelope(input: { messageId: string; userId: string; email: string }) {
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
      name: 'Ada Lovelace',
      registeredAt: '2026-12-01T12:00:00.000Z',
    },
  };
}

async function mailpitMessageCount(apiUrl: string): Promise<number> {
  const response = await fetch(`${apiUrl}/api/v1/messages`);
  if (!response.ok) {
    throw new Error(`Mailpit API ${response.status}`);
  }
  const body = (await response.json()) as { total?: number; messages?: unknown[] };
  if (typeof body.total === 'number') {
    return body.total;
  }
  return Array.isArray(body.messages) ? body.messages.length : 0;
}

async function clearMailpit(apiUrl: string): Promise<void> {
  await fetch(`${apiUrl}/api/v1/messages`, { method: 'DELETE' });
}

describe('NotifyVideoFailedUseCase (integration AC-60/AC-61)', () => {
  let infra: NotificationIntegrationInfra;
  let prisma: PrismaClient;
  let contacts: PrismaUserContactRepository;
  let notifications: PrismaNotificationRepository;
  let upsertContact: UpsertUserContactUseCase;
  let notify: NotifyVideoFailedUseCase;

  beforeAll(async () => {
    infra = await ensureNotificationIntegrationInfra();
    prisma = new PrismaClient({ datasources: { db: { url: infra.databaseUrl } } });
    await prisma.$connect();
    contacts = new PrismaUserContactRepository(prisma as unknown as PrismaService);
    notifications = new PrismaNotificationRepository(prisma as unknown as PrismaService);
    upsertContact = new UpsertUserContactUseCase(contacts);
    const emailSender = new SmtpEmailSender(infra.emailFrom, infra.smtpHost, infra.smtpPort);
    notify = new NotifyVideoFailedUseCase(contacts, notifications, emailSender);
    await clearMailpit(infra.mailpitApiUrl);
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await prisma.notification.deleteMany();
    await prisma.inbox.deleteMany();
    await prisma.userContact.deleteMany();
    await clearMailpit(infra.mailpitApiUrl);
  });

  it('sends one e-mail to Mailpit and records audit (AC-60)', async () => {
    const userId = randomUUID();
    const videoId = randomUUID();
    const messageId = randomUUID();
    const email = `ada-${userId.slice(0, 8)}@example.com`;

    await upsertContact.execute(registeredEnvelope({ messageId: randomUUID(), userId, email }));

    await expect(
      notify.execute(
        failedEnvelope({
          messageId,
          userId,
          videoId,
          fileName: 'corrupted.mp4',
        }),
      ),
    ).resolves.toBe('applied');

    await expect(mailpitMessageCount(infra.mailpitApiUrl)).resolves.toBe(1);
    await expect(prisma.notification.count()).resolves.toBe(1);
    const row = await prisma.notification.findFirst();
    expect(row).toMatchObject({
      userId,
      videoId,
      channel: 'EMAIL',
      status: 'SENT',
    });
  });

  it('does not send a second e-mail for duplicate video.failed (AC-61)', async () => {
    const userId = randomUUID();
    const videoId = randomUUID();
    const messageId = randomUUID();
    const email = `dup-${userId.slice(0, 8)}@example.com`;

    await upsertContact.execute(registeredEnvelope({ messageId: randomUUID(), userId, email }));

    const envelope = failedEnvelope({
      messageId,
      userId,
      videoId,
      fileName: 'dup.mp4',
    });

    await expect(notify.execute(envelope)).resolves.toBe('applied');
    await expect(notify.execute(envelope)).resolves.toBe('duplicate');

    await expect(mailpitMessageCount(infra.mailpitApiUrl)).resolves.toBe(1);
    await expect(prisma.notification.count()).resolves.toBe(1);
  });
});
