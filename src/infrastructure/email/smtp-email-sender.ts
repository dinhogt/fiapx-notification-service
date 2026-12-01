import { Injectable, Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { EmailSender, SendEmailInput, SendEmailResult } from '../../domain/ports/email-sender';

@Injectable()
export class SmtpEmailSender implements EmailSender {
  private readonly logger = new Logger(SmtpEmailSender.name);
  private readonly transporter: Transporter;

  constructor(
    private readonly from: string,
    host: string,
    port: number,
  ) {
    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: false,
      tls: { rejectUnauthorized: false },
    });
  }

  async send(input: SendEmailInput): Promise<SendEmailResult> {
    const info = await this.transporter.sendMail({
      from: this.from,
      to: input.to,
      subject: input.subject,
      text: input.textBody,
    });
    const providerMessageId =
      typeof info.messageId === 'string' && info.messageId.length > 0 ? info.messageId : undefined;
    this.logger.debug(`SMTP accepted messageId=${providerMessageId ?? 'n/a'}`);
    return { providerMessageId };
  }
}
