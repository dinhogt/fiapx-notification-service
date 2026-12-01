import { SendEmailCommand, SESClient } from '@aws-sdk/client-ses';
import { Injectable, Logger } from '@nestjs/common';
import type { EmailSender, SendEmailInput, SendEmailResult } from '../../domain/ports/email-sender';

export type SesEmailSenderOptions = {
  from: string;
  region: string;
  endpoint?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
};

/**
 * SES adapter for homolog (ADR-012). Sandbox only delivers to verified addresses.
 */
@Injectable()
export class SesEmailSender implements EmailSender {
  private readonly logger = new Logger(SesEmailSender.name);
  private readonly client: SESClient;

  constructor(private readonly options: SesEmailSenderOptions) {
    this.client = new SESClient({
      region: options.region,
      endpoint: options.endpoint,
      credentials:
        options.accessKeyId && options.secretAccessKey
          ? {
              accessKeyId: options.accessKeyId,
              secretAccessKey: options.secretAccessKey,
            }
          : undefined,
    });
  }

  async send(input: SendEmailInput): Promise<SendEmailResult> {
    const response = await this.client.send(
      new SendEmailCommand({
        Source: this.options.from,
        Destination: { ToAddresses: [input.to] },
        Message: {
          Subject: { Data: input.subject, Charset: 'UTF-8' },
          Body: {
            Text: { Data: input.textBody, Charset: 'UTF-8' },
          },
        },
      }),
    );
    const providerMessageId = response.MessageId;
    this.logger.debug(`SES accepted messageId=${providerMessageId ?? 'n/a'}`);
    return { providerMessageId };
  }
}
