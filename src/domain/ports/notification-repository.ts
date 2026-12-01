export type RecordNotificationInput = {
  messageId: string;
  type: string;
  userId: string;
  videoId: string;
  providerMessageId?: string | null;
};

/**
 * Inbox + notifications audit (B2 / B4).
 */
export interface NotificationRepository {
  hasInbox(messageId: string): Promise<boolean>;

  recordSent(input: RecordNotificationInput): Promise<'saved' | 'duplicate'>;
}
