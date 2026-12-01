/**
 * Fixed pt-BR failure e-mail (ADR-012 / T-13). `fileName` is escaped/truncated; no signed links.
 */
export function buildFailureEmail(input: {
  recipientName: string;
  fileName: string;
  failureMessage: string;
  failedAt: string;
}): { subject: string; textBody: string } {
  const safeName = escapeUserText(input.recipientName, 120);
  const safeFileName = escapeUserText(input.fileName, 255);
  const safeReason = escapeUserText(input.failureMessage, 500);
  const safeWhen = escapeUserText(input.failedAt, 40);

  return {
    subject: `FIAP X — falha no processamento de "${safeFileName}"`,
    textBody: [
      `Olá, ${safeName}.`,
      '',
      `Não foi possível processar o vídeo "${safeFileName}".`,
      `Motivo: ${safeReason}`,
      `Data: ${safeWhen}`,
      '',
      'Esta mensagem é automática. Nenhum link de download é enviado por e-mail.',
    ].join('\n'),
  };
}

export function escapeUserText(value: string, maxLen: number): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, maxLen);
}
