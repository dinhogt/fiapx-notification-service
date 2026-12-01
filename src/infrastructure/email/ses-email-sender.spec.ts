const send = jest.fn();

jest.mock('@aws-sdk/client-ses', () => ({
  SESClient: jest.fn().mockImplementation(() => ({ send })),
  SendEmailCommand: jest.fn().mockImplementation((input: unknown) => ({
    __type: 'SendEmailCommand',
    input,
  })),
}));

import { SendEmailCommand, SESClient } from '@aws-sdk/client-ses';
import { SesEmailSender } from './ses-email-sender';

describe('SesEmailSender', () => {
  beforeEach(() => {
    send.mockReset();
    jest.mocked(SendEmailCommand).mockClear();
    jest.mocked(SESClient).mockClear();
  });

  it('sends via SES and returns MessageId', async () => {
    send.mockResolvedValueOnce({ MessageId: 'ses-msg-1' });
    const sender = new SesEmailSender({
      from: 'noreply@example.com',
      region: 'us-east-1',
      endpoint: 'http://localhost:4566',
      accessKeyId: 'test',
      secretAccessKey: 'test',
    });

    await expect(
      sender.send({ to: 'user@example.com', subject: 'Assunto', textBody: 'Corpo' }),
    ).resolves.toEqual({ providerMessageId: 'ses-msg-1' });

    expect(SendEmailCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        Source: 'noreply@example.com',
        Destination: { ToAddresses: ['user@example.com'] },
        Message: {
          Subject: { Data: 'Assunto', Charset: 'UTF-8' },
          Body: { Text: { Data: 'Corpo', Charset: 'UTF-8' } },
        },
      }),
    );
  });

  it('builds client without static credentials when keys are absent', () => {
    expect(
      () =>
        new SesEmailSender({
          from: 'noreply@example.com',
          region: 'us-east-1',
        }),
    ).not.toThrow();
    expect(SESClient).toHaveBeenCalledWith(
      expect.objectContaining({
        region: 'us-east-1',
        credentials: undefined,
      }),
    );
  });
});
