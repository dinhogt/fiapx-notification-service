/* eslint-disable @typescript-eslint/require-await */
import { PrismaUserContactRepository } from './prisma-user-contact.repository';
import type { PrismaService } from './prisma.service';

describe('PrismaUserContactRepository', () => {
  it('returns duplicate when inbox already exists', async () => {
    const prisma = {
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<void>) => {
        await fn({
          inbox: {
            findUnique: jest.fn(async () => ({ messageId: 'm1' })),
            create: jest.fn(),
          },
          userContact: { upsert: jest.fn() },
        });
      }),
      userContact: {
        findUnique: jest.fn(async () => null),
      },
    } as unknown as PrismaService;

    const repo = new PrismaUserContactRepository(prisma);
    await expect(
      repo.upsertWithInbox({
        contact: { userId: 'u1', email: 'a@b.com', name: 'Ada' },
        inbox: { messageId: 'm1', type: 'user.registered' },
      }),
    ).resolves.toBe('duplicate');
  });

  it('returns saved and findByUserId maps row', async () => {
    const upsert = jest.fn(async () => undefined);
    const create = jest.fn(async () => undefined);
    const prisma = {
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<void>) => {
        await fn({
          inbox: {
            findUnique: jest.fn(async () => null),
            create,
          },
          userContact: { upsert },
        });
      }),
      userContact: {
        findUnique: jest.fn(async () => ({
          userId: 'u1',
          email: 'a@b.com',
          name: 'Ada',
        })),
      },
    } as unknown as PrismaService;

    const repo = new PrismaUserContactRepository(prisma);
    await expect(
      repo.upsertWithInbox({
        contact: { userId: 'u1', email: 'a@b.com', name: 'Ada' },
        inbox: { messageId: 'm2', type: 'user.registered' },
      }),
    ).resolves.toBe('saved');
    expect(create).toHaveBeenCalled();
    expect(upsert).toHaveBeenCalled();
    await expect(repo.findByUserId('u1')).resolves.toEqual({
      userId: 'u1',
      email: 'a@b.com',
      name: 'Ada',
    });
    (prisma.userContact.findUnique as jest.Mock).mockResolvedValueOnce(null);
    await expect(repo.findByUserId('missing')).resolves.toBeNull();
  });

  it('rethrows unexpected transaction errors', async () => {
    const prisma = {
      $transaction: jest.fn(async () => {
        throw new Error('boom');
      }),
    } as unknown as PrismaService;

    const repo = new PrismaUserContactRepository(prisma);
    await expect(
      repo.upsertWithInbox({
        contact: { userId: 'u1', email: 'a@b.com', name: 'Ada' },
        inbox: { messageId: 'm3', type: 'user.registered' },
      }),
    ).rejects.toThrow('boom');
  });
});
