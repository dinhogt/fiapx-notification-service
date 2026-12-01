export type UserContactRecord = {
  userId: string;
  email: string;
  name: string;
};

export type InboxRecord = {
  messageId: string;
  type: string;
};

/**
 * Persists contact replica + inbox in one transaction (B2 / D18).
 */
export interface UserContactRepository {
  upsertWithInbox(input: {
    contact: UserContactRecord;
    inbox: InboxRecord;
  }): Promise<'saved' | 'duplicate'>;

  findByUserId(userId: string): Promise<UserContactRecord | null>;
}
