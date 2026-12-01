/* eslint-disable @typescript-eslint/require-await */
import { ReceiveMessageCommand } from '@aws-sdk/client-sqs';
import { UserContactsConsumerService } from './user-contacts-consumer.service';
import type { UpsertUserContactUseCase } from '../../application/upsert-user-contact.use-case';
import type { NotificationEnv } from '../config/env';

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
    USER_CONTACTS_QUEUE_URL: 'http://localhost:4566/000000000000/user-contacts',
    ...overrides,
  } as NotificationEnv;
}

function deleteCalls(): unknown[] {
  return send.mock.calls
    .map((call: unknown[]) => call[0] as { __type?: string })
    .filter((cmd) => cmd.__type === 'DeleteMessageCommand');
}

describe('UserContactsConsumerService', () => {
  beforeEach(() => {
    send.mockReset();
    jest.mocked(ReceiveMessageCommand).mockClear();
  });

  it('onModuleInit is a no-op in test env', () => {
    const upsert = { execute: jest.fn() } as unknown as UpsertUserContactUseCase;
    const consumer = new UserContactsConsumerService(upsert, makeEnv());
    consumer.onModuleInit();
    consumer.onModuleDestroy();
    expect(send).not.toHaveBeenCalled();
  });

  it('onModuleInit starts polling outside test env', () => {
    jest.useFakeTimers();
    const upsert = { execute: jest.fn() } as unknown as UpsertUserContactUseCase;
    send.mockResolvedValue({ Messages: [] });
    const consumer = new UserContactsConsumerService(
      upsert,
      makeEnv({ APP_ENV: 'local', NODE_ENV: 'development' }),
    );
    consumer.onModuleInit();
    expect(send).toHaveBeenCalled();
    consumer.onModuleDestroy();
    jest.useRealTimers();
  });

  it('deletes after successful apply and unwraps SNS Message', async () => {
    const execute = jest.fn(async () => 'applied' as const);
    const upsert = { execute } as unknown as UpsertUserContactUseCase;
    const envelope = {
      messageId: '11111111-1111-4111-8111-111111111111',
      type: 'user.registered',
    };
    send.mockResolvedValueOnce({
      Messages: [
        {
          Body: JSON.stringify({ Message: JSON.stringify(envelope) }),
          ReceiptHandle: 'rh-1',
        },
      ],
    });
    send.mockResolvedValue({});

    const consumer = new UserContactsConsumerService(upsert, makeEnv());
    await consumer.drain();

    expect(execute).toHaveBeenCalledWith(envelope);
    expect(deleteCalls()).toHaveLength(1);
  });

  it('deletes invalid JSON without calling use case', async () => {
    const execute = jest.fn();
    const upsert = { execute } as unknown as UpsertUserContactUseCase;
    send.mockResolvedValueOnce({
      Messages: [{ Body: 'not-json', ReceiptHandle: 'rh-bad' }],
    });
    send.mockResolvedValue({});

    const consumer = new UserContactsConsumerService(upsert, makeEnv());
    await consumer.drain();

    expect(execute).not.toHaveBeenCalled();
    expect(deleteCalls()).toHaveLength(1);
  });

  it('does not delete when use case throws (retry via VT)', async () => {
    const execute = jest.fn(async () => {
      throw new Error('db down');
    });
    const upsert = { execute } as unknown as UpsertUserContactUseCase;
    send.mockResolvedValueOnce({
      Messages: [
        {
          Body: JSON.stringify({ type: 'user.registered' }),
          ReceiptHandle: 'rh-retry',
        },
      ],
    });

    const consumer = new UserContactsConsumerService(upsert, makeEnv());
    await consumer.drain();

    expect(deleteCalls()).toHaveLength(0);
  });

  it('processBody delegates to use case', async () => {
    const execute = jest.fn(async () => 'duplicate' as const);
    const upsert = { execute } as unknown as UpsertUserContactUseCase;
    const consumer = new UserContactsConsumerService(upsert, makeEnv());
    await expect(consumer.processBody({ x: 1 })).resolves.toBe('duplicate');
    expect(execute).toHaveBeenCalledWith({ x: 1 });
  });

  it('builds client without static credentials when keys are absent', () => {
    const upsert = { execute: jest.fn() } as unknown as UpsertUserContactUseCase;
    expect(
      () =>
        new UserContactsConsumerService(
          upsert,
          makeEnv({
            AWS_ACCESS_KEY_ID: undefined,
            AWS_SECRET_ACCESS_KEY: undefined,
          }),
        ),
    ).not.toThrow();
  });

  it('skips messages without body or receipt handle', async () => {
    const execute = jest.fn();
    const upsert = { execute } as unknown as UpsertUserContactUseCase;
    send.mockResolvedValueOnce({
      Messages: [{ Body: undefined, ReceiptHandle: undefined }, {}],
    });

    const consumer = new UserContactsConsumerService(upsert, makeEnv());
    await consumer.drain();

    expect(execute).not.toHaveBeenCalled();
    expect(deleteCalls()).toHaveLength(0);
  });

  it('deletes when SNS Message field is not JSON', async () => {
    const execute = jest.fn();
    const upsert = { execute } as unknown as UpsertUserContactUseCase;
    send.mockResolvedValueOnce({
      Messages: [{ Body: JSON.stringify({ Message: '{bad' }), ReceiptHandle: 'rh-sns' }],
    });
    send.mockResolvedValue({});

    const consumer = new UserContactsConsumerService(upsert, makeEnv());
    await consumer.drain();

    expect(execute).not.toHaveBeenCalled();
    expect(deleteCalls()).toHaveLength(1);
  });

  it('deletes invalid_message results after use case', async () => {
    const execute = jest.fn(async () => 'invalid_message' as const);
    const upsert = { execute } as unknown as UpsertUserContactUseCase;
    send.mockResolvedValueOnce({
      Messages: [{ Body: JSON.stringify({ nope: true }), ReceiptHandle: 'rh-inv' }],
    });
    send.mockResolvedValue({});

    const consumer = new UserContactsConsumerService(upsert, makeEnv());
    await consumer.drain();

    expect(deleteCalls()).toHaveLength(1);
  });

  it('logs poll failures without throwing', async () => {
    const upsert = { execute: jest.fn() } as unknown as UpsertUserContactUseCase;
    send.mockRejectedValueOnce(new Error('sqs down'));

    const consumer = new UserContactsConsumerService(upsert, makeEnv());
    await expect(consumer.drain()).resolves.toBeUndefined();
  });

  it('ignores concurrent drain while already running', async () => {
    const upsert = { execute: jest.fn() } as unknown as UpsertUserContactUseCase;
    let resolveReceive: ((value: { Messages: never[] }) => void) | undefined;
    send.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveReceive = resolve;
        }),
    );

    const consumer = new UserContactsConsumerService(upsert, makeEnv());
    const first = consumer.drain();
    const second = consumer.drain();
    resolveReceive?.({ Messages: [] });
    await Promise.all([first, second]);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
