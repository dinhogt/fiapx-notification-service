import { buildFailureEmail, escapeUserText } from './failure-email-template';

describe('failure-email-template', () => {
  it('escapes and truncates fileName (T-13)', () => {
    const email = buildFailureEmail({
      recipientName: 'Ada',
      fileName: 'a<script>"evil".mp4',
      failureMessage: 'Motivo',
      failedAt: '2026-12-01T12:00:00.000Z',
    });
    expect(email.subject).toContain('&lt;script&gt;');
    expect(email.subject).toContain('&quot;evil&quot;');
    expect(email.textBody).toContain('&lt;script&gt;');
    expect(email.textBody).not.toContain('<script>');
  });

  it('escapeUserText strips CR/LF', () => {
    expect(escapeUserText('a\r\nBcc: x@y.com', 100)).toBe('a Bcc: x@y.com');
  });
});
