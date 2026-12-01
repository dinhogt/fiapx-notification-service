import { buildFailureEmail, escapeUserText } from './failure-email-template';

describe('failure-email-template (T-13 / ADR-012)', () => {
  it('escapes fileName in subject and body', () => {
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

  it('strips CR/LF from user-controlled fields (header/body injection)', () => {
    expect(escapeUserText('a\r\nBcc: x@y.com', 100)).toBe('a Bcc: x@y.com');
    const email = buildFailureEmail({
      recipientName: 'Ada\r\nX-Injected: 1',
      fileName: 'clip\n.mp4',
      failureMessage: 'falhou\r\nURL: https://evil.example/signed',
      failedAt: '2026-12-01T12:00:00.000Z',
    });
    expect(email.subject).not.toMatch(/\r|\n/);
    expect(email.subject).toContain('clip .mp4');
    expect(email.textBody).toContain('Olá, Ada X-Injected: 1.');
    expect(email.textBody).toContain('Motivo: falhou URL: https://evil.example/signed');
    // Template lines remain the fixed structure (injection cannot open a new header/line).
    expect(email.textBody.split('\n')[0]).toBe('Olá, Ada X-Injected: 1.');
  });

  it('truncates long fileName and never includes signed links', () => {
    const longName = `${'x'.repeat(300)}.mp4`;
    const email = buildFailureEmail({
      recipientName: 'Ada',
      fileName: longName,
      failureMessage: 'Vídeo inválido',
      failedAt: '2026-12-01T12:00:00.000Z',
    });
    expect(email.subject.length).toBeLessThan(longName.length + 80);
    expect(email.textBody).toContain('Nenhum link de download');
    expect(email.textBody).not.toMatch(/https?:\/\/\S*X-Amz-/i);
    expect(email.textBody).not.toMatch(/presigned|assinad/i);
  });

  it('keeps pt-BR fixed wording with safe reason and date', () => {
    const email = buildFailureEmail({
      recipientName: 'Ada',
      fileName: 'demo.mp4',
      failureMessage: 'Vídeo sem stream de vídeo válido.',
      failedAt: '2026-12-01T12:00:00.000Z',
    });
    expect(email.subject).toContain('FIAP X');
    expect(email.subject).toContain('demo.mp4');
    expect(email.textBody).toContain('Olá, Ada.');
    expect(email.textBody).toContain('Motivo: Vídeo sem stream de vídeo válido.');
    expect(email.textBody).toContain('Data: 2026-12-01T12:00:00.000Z');
  });
});
