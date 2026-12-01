export type SendEmailInput = {
  to: string;
  subject: string;
  textBody: string;
};

export type SendEmailResult = {
  providerMessageId?: string;
};

/**
 * Outbound e-mail port (ADR-012). Adapters: SMTP/Mailpit (local) and SES (homolog).
 */
export interface EmailSender {
  send(input: SendEmailInput): Promise<SendEmailResult>;
}
