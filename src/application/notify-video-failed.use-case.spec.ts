/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/unbound-method, @typescript-eslint/no-unsafe-assignment */
import { ContactNotFoundError } from '../domain/contact-not-found.error';
import type { EmailSender } from '../domain/ports/email-sender';
import type { NotificationRepository } from '../domain/ports/notification-repository';
import type { UserContactRepository } from '../domain/ports/user-contact-repository';
import { NotifyVideoFailedUseCase } from './notify-video-failed.use-case';

const messageId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const videoId = '33333333-3333-4333-8333-333333333333';

function failedEnvelope(overrides: Record<string, unknown> = {}) {
  return {
    messageId,
    type: 'video.failed',
    version: 1,
    occurredAt: '2026-12-01T12:00:00.000Z',
    correlationId: '44444444-4444-4444-8444-444444444444',
    causationId: null,
    traceparent: '00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbb-01',
    source: 'video-worker',
    payload: {
      videoId,
      userId,
      fileName: 'demo.mp4',
      failureCode: 'INVALID_VIDEO',
      failureMessage: 'Vídeo sem stream de vídeo válido.',
      attempts: 1,
      failedAt: '2026-12-01T12:00:00.000Z',
    },
    ...overrides,
  };
}

describe('NotifyVideoFailedUseCase', () => {
  function setup(overrides?: {
    hasInbox?: boolean;
    contact?: { userId: string; email: string; name: string } | null;
    send?: EmailSender['send'];
    recordSent?: NotificationRepository['recordSent'];
  }) {
    const contacts = {
      findByUserId: jest.fn(async () =>
        overrides && 'contact' in overrides
          ? overrides.contact
          : { userId, email: 'ada@example.com', name: 'Ada' },
      ),
      upsertWithInbox: jest.fn(),
    } as unknown as UserContactRepository;

    const notifications = {
      hasInbox: jest.fn(async () => overrides?.hasInbox ?? false),
      recordSent: jest.fn(overrides?.recordSent ?? (async () => 'saved' as const)),
    } as unknown as NotificationRepository;

    const emailSender = {
      send: jest.fn(overrides?.send ?? (async () => ({ providerMessageId: 'smtp-1' }))),
    } as unknown as EmailSender;

    return {
      useCase: new NotifyVideoFailedUseCase(contacts, notifications, emailSender),
      contacts,
      notifications,
      emailSender,
    };
  }

  it('sends e-mail and records notification (AC-60)', async () => {
    const { useCase, emailSender, notifications } = setup();
    await expect(useCase.execute(failedEnvelope())).resolves.toBe('applied');
    expect(emailSender.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'ada@example.com',
        subject: expect.stringContaining('demo.mp4'),
      }),
    );
    expect(notifications.recordSent).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId,
        userId,
        videoId,
        providerMessageId: 'smtp-1',
      }),
    );
  });

  it('skips send on duplicate inbox (AC-61)', async () => {
    const { useCase, emailSender } = setup({ hasInbox: true });
    await expect(useCase.execute(failedEnvelope())).resolves.toBe('duplicate');
    expect(emailSender.send).not.toHaveBeenCalled();
  });

  it('throws ContactNotFoundError when replica is missing (retry)', async () => {
    const { useCase, emailSender } = setup({ contact: null });
    await expect(useCase.execute(failedEnvelope())).rejects.toBeInstanceOf(ContactNotFoundError);
    expect(emailSender.send).not.toHaveBeenCalled();
  });

  it('rejects invalid messages', async () => {
    const { useCase, emailSender } = setup();
    await expect(useCase.execute({ nope: true })).resolves.toBe('invalid_message');
    expect(emailSender.send).not.toHaveBeenCalled();
  });
});
