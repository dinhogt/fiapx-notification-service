/* eslint-disable @typescript-eslint/require-await */
import { PrismaNotificationRepository } from './prisma-notification.repository';
import type { PrismaService } from './prisma.service';

describe('PrismaNotificationRepository', () => {
  it('hasInbox returns true/false', async () => {
    const prisma = {
      inbox: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({ messageId: 'm1' })
          .mockResolvedValueOnce(null),
      },
    } as unknown as PrismaService;
    const repo = new PrismaNotificationRepository(prisma);
    await expect(repo.hasInbox('m1')).resolves.toBe(true);
    await expect(repo.hasInbox('m2')).resolves.toBe(false);
  });

  it('recordSent saves inbox + notification and detects duplicate', async () => {
    const createInbox = jest.fn(async () => undefined);
    const createNotification = jest.fn(async () => undefined);
    const prisma = {
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<void>) => {
        await fn({
          inbox: {
            findUnique: jest.fn(async () => null),
            create: createInbox,
          },
          notification: { create: createNotification },
        });
      }),
    } as unknown as PrismaService;

    const repo = new PrismaNotificationRepository(prisma);
    await expect(
      repo.recordSent({
        messageId: 'm1',
        type: 'video.failed',
        userId: 'u1',
        videoId: 'v1',
        providerMessageId: 'p1',
      }),
    ).resolves.toBe('saved');
    expect(createInbox).toHaveBeenCalled();
    expect(createNotification).toHaveBeenCalled();

    const dup = {
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<void>) => {
        await fn({
          inbox: {
            findUnique: jest.fn(async () => ({ messageId: 'm1' })),
            create: jest.fn(),
          },
          notification: { create: jest.fn() },
        });
      }),
    } as unknown as PrismaService;
    await expect(
      new PrismaNotificationRepository(dup).recordSent({
        messageId: 'm1',
        type: 'video.failed',
        userId: 'u1',
        videoId: 'v1',
      }),
    ).resolves.toBe('duplicate');
  });
});
