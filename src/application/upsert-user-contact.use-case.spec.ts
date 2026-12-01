/* eslint-disable @typescript-eslint/require-await */
import { UpsertUserContactUseCase } from './upsert-user-contact.use-case';
import type { UserContactRepository } from '../domain/ports/user-contact-repository';

const messageId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';

function registeredEnvelope(overrides: Record<string, unknown> = {}) {
  return {
    messageId,
    type: 'user.registered',
    version: 1,
    occurredAt: '2026-12-01T12:00:00.000Z',
    correlationId: '33333333-3333-4333-8333-333333333333',
    causationId: null,
    traceparent: '00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbb-01',
    source: 'auth-service',
    payload: {
      userId,
      email: 'user@example.com',
      name: 'Ada Lovelace',
      registeredAt: '2026-12-01T12:00:00.000Z',
    },
    ...overrides,
  };
}

describe('UpsertUserContactUseCase', () => {
  it('upserts contact and returns applied', async () => {
    const upsertWithInbox = jest.fn(async () => 'saved' as const);
    const contacts = { upsertWithInbox, findByUserId: jest.fn() } as UserContactRepository;
    const useCase = new UpsertUserContactUseCase(contacts);

    await expect(useCase.execute(registeredEnvelope())).resolves.toBe('applied');
    expect(upsertWithInbox).toHaveBeenCalledWith({
      contact: {
        userId,
        email: 'user@example.com',
        name: 'Ada Lovelace',
      },
      inbox: { messageId, type: 'user.registered' },
    });
  });

  it('returns duplicate when inbox already has messageId', async () => {
    const contacts = {
      upsertWithInbox: jest.fn(async () => 'duplicate' as const),
      findByUserId: jest.fn(),
    } as UserContactRepository;
    const useCase = new UpsertUserContactUseCase(contacts);

    await expect(useCase.execute(registeredEnvelope())).resolves.toBe('duplicate');
  });

  it('rejects invalid payloads and wrong message types', async () => {
    const upsertWithInbox = jest.fn();
    const contacts = { upsertWithInbox, findByUserId: jest.fn() } as UserContactRepository;
    const useCase = new UpsertUserContactUseCase(contacts);

    await expect(useCase.execute({ not: 'a message' })).resolves.toBe('invalid_message');
    await expect(
      useCase.execute({
        ...registeredEnvelope(),
        type: 'video.failed',
        payload: {
          videoId: userId,
          userId,
          fileName: 'a.mp4',
          failureCode: 'NO_FRAMES',
          failureMessage: 'x',
          attempts: 1,
          failedAt: '2026-12-01T12:00:00.000Z',
        },
      }),
    ).resolves.toBe('invalid_message');
    expect(upsertWithInbox).not.toHaveBeenCalled();
  });
});
