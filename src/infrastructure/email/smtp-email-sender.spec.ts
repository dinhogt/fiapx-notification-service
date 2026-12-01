const sendMail = jest.fn();

jest.mock('nodemailer', () => ({
  __esModule: true,
  default: {
    createTransport: jest.fn(() => ({ sendMail })),
  },
}));

import { SmtpEmailSender } from './smtp-email-sender';

describe('SmtpEmailSender', () => {
  beforeEach(() => {
    sendMail.mockReset();
  });

  it('sends mail and returns provider message id', async () => {
    sendMail.mockResolvedValueOnce({ messageId: '<abc@example.com>' });
    const sender = new SmtpEmailSender('from@example.com', 'localhost', 1025);
    await expect(
      sender.send({ to: 'to@example.com', subject: 's', textBody: 'body' }),
    ).resolves.toEqual({ providerMessageId: '<abc@example.com>' });
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'from@example.com',
        to: 'to@example.com',
        subject: 's',
        text: 'body',
      }),
    );
  });

  it('omits providerMessageId when absent', async () => {
    sendMail.mockResolvedValueOnce({});
    const sender = new SmtpEmailSender('from@example.com', 'localhost', 1025);
    await expect(
      sender.send({ to: 'to@example.com', subject: 's', textBody: 'body' }),
    ).resolves.toEqual({ providerMessageId: undefined });
  });
});
