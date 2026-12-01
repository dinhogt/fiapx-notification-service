/* eslint-disable @typescript-eslint/require-await */
import { ReceiveMessageCommand } from '@aws-sdk/client-sqs';
import { ContactNotFoundError } from '../../domain/contact-not-found.error';
import type { NotifyVideoFailedUseCase } from '../../application/notify-video-failed.use-case';
import type { NotificationEnv } from '../config/env';
import { NotificationsConsumerService } from './notifications-consumer.service';

const send = jest.fn();

jest.mock('@aws-sdk/client-sqs', () => ({
  SQSClient: jest.fn().mockImplementation(() => ({ send })),
  ReceiveMessageCommand: jest.fn().mockImplementation((input: unknown) => ({
    __type: 'ReceiveMessageCommand',
    input,
  })),
  DeleteMessageCommand: jest.fn().mockImplementation((input: unknown) => ({
    __type: 'DeleteMessageCommand',
    input,
  })),
}));

function makeEnv(overrides: Partial<NotificationEnv> = {}): NotificationEnv {
  return {
    APP_ENV: 'test',
    NODE_ENV: 'test',
    AWS_REGION: 'us-east-1',
    AWS_ENDPOINT: 'http://localhost:4566',
    AWS_ACCESS_KEY_ID: 'test',
    AWS_SECRET_ACCESS_KEY: 'test',
    NOTIFICATIONS_QUEUE_URL: 'http://localhost:4566/000000000000/notifications',
    ...overrides,
  } as NotificationEnv;
}

function deleteCalls(): unknown[] {
  return send.mock.calls
    .map((call: unknown[]) => call[0] as { __type?: string })
    .filter((cmd) => cmd.__type === 'DeleteMessageCommand');
}

describe('NotificationsConsumerService', () => {
  beforeEach(() => {
    send.mockReset();
    jest.mocked(ReceiveMessageCommand).mockClear();
  });

  it('onModuleInit is a no-op in test env', () => {
    const notify = { execute: jest.fn() } as unknown as NotifyVideoFailedUseCase;
    const consumer = new NotificationsConsumerService(notify, makeEnv());
    consumer.onModuleInit();
    consumer.onModuleDestroy();
    expect(send).not.toHaveBeenCalled();
  });

  it('deletes after applied and does not delete on ContactNotFoundError', async () => {
    const execute = jest
      .fn()
      .mockResolvedValueOnce('applied')
      .mockRejectedValueOnce(new ContactNotFoundError('u1'));
    const notify = { execute } as unknown as NotifyVideoFailedUseCase;

    send
      .mockResolvedValueOnce({
        Messages: [{ Body: JSON.stringify({ ok: true }), ReceiptHandle: 'rh-1' }],
      })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        Messages: [{ Body: JSON.stringify({ ok: true }), ReceiptHandle: 'rh-2' }],
      });

    const consumer = new NotificationsConsumerService(notify, makeEnv());
    await consumer.drain();
    expect(deleteCalls()).toHaveLength(1);

    await consumer.drain();
    expect(deleteCalls()).toHaveLength(1);
  });

  it('deletes invalid JSON and invalid_message', async () => {
    const execute = jest.fn(async () => 'invalid_message' as const);
    const notify = { execute } as unknown as NotifyVideoFailedUseCase;
    send
      .mockResolvedValueOnce({
        Messages: [{ Body: 'not-json', ReceiptHandle: 'rh-bad' }],
      })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        Messages: [{ Body: JSON.stringify({ x: 1 }), ReceiptHandle: 'rh-inv' }],
      })
      .mockResolvedValueOnce({});

    const consumer = new NotificationsConsumerService(notify, makeEnv());
    await consumer.drain();
    await consumer.drain();
    expect(deleteCalls()).toHaveLength(2);
  });

  it('processBody delegates to use case', async () => {
    const execute = jest.fn(async () => 'duplicate' as const);
    const notify = { execute } as unknown as NotifyVideoFailedUseCase;
    const consumer = new NotificationsConsumerService(notify, makeEnv());
    await expect(consumer.processBody({ a: 1 })).resolves.toBe('duplicate');
  });

  it('onModuleInit starts polling outside test env', () => {
    jest.useFakeTimers();
    const notify = { execute: jest.fn() } as unknown as NotifyVideoFailedUseCase;
    send.mockResolvedValue({ Messages: [] });
    const consumer = new NotificationsConsumerService(
      notify,
      makeEnv({ APP_ENV: 'local', NODE_ENV: 'development' }),
    );
    consumer.onModuleInit();
    expect(send).toHaveBeenCalled();
    consumer.onModuleDestroy();
    jest.useRealTimers();
  });

  it('unwraps SNS Message and deletes; skips empty messages; logs poll errors', async () => {
    const execute = jest.fn(async () => 'applied' as const);
    const notify = { execute } as unknown as NotifyVideoFailedUseCase;

    send.mockResolvedValueOnce({
      Messages: [
        {},
        {
          Body: JSON.stringify({ Message: JSON.stringify({ type: 'video.failed' }) }),
          ReceiptHandle: 'rh-sns',
        },
      ],
    });
    send.mockResolvedValueOnce({});
    const consumer = new NotificationsConsumerService(notify, makeEnv());
    await consumer.drain();
    expect(execute).toHaveBeenCalled();
    expect(deleteCalls()).toHaveLength(1);

    send.mockResolvedValueOnce({
      Messages: [{ Body: JSON.stringify({ Message: '{bad' }), ReceiptHandle: 'rh-bad-sns' }],
    });
    send.mockResolvedValueOnce({});
    await consumer.drain();
    expect(deleteCalls()).toHaveLength(2);

    send.mockRejectedValueOnce(new Error('sqs down'));
    await expect(consumer.drain()).resolves.toBeUndefined();
  });

  it('does not delete when use case throws generic error', async () => {
    const execute = jest.fn(async () => {
      throw new Error('smtp down');
    });
    const notify = { execute } as unknown as NotifyVideoFailedUseCase;
    send.mockResolvedValueOnce({
      Messages: [{ Body: JSON.stringify({ x: 1 }), ReceiptHandle: 'rh-retry' }],
    });
    const consumer = new NotificationsConsumerService(notify, makeEnv());
    await consumer.drain();
    expect(deleteCalls()).toHaveLength(0);
  });
});
