export class ContactNotFoundError extends Error {
  constructor(userId: string) {
    super(`user contact not found for userId=${userId}`);
    this.name = 'ContactNotFoundError';
  }
}
