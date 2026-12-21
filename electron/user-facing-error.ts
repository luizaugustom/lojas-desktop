const DEFAULT_FALLBACK = 'Ocorreu um erro. Tente novamente.';

const PORTUGUESE_HINT =
  /[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ]|\b(não|nao|obrigat[oó]ri[oa]|inválid[oa]|invalido|encontrad[oa]|tente|erro|campo|deve|falha|arquivo)\b/i;

const ENGLISH_HINT =
  /\b(must|should|cannot|failed|failure|invalid|unauthorized|forbidden|required|unexpected|network error|timeout|timed out|enoent|econnrefused)\b/i;

export function toUserFacingErrorMessage(raw: unknown, fallback: string = DEFAULT_FALLBACK): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (PORTUGUESE_HINT.test(trimmed) && !ENGLISH_HINT.test(trimmed)) return trimmed;
  if (ENGLISH_HINT.test(trimmed) || (/^[\x00-\x7F]+$/.test(trimmed) && /[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(trimmed))) {
    return fallback;
  }
  return trimmed;
}

export function friendlyElectronError(error: unknown, fallback: string): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : error && typeof error === 'object' && 'message' in error
          ? String((error as { message?: unknown }).message ?? '')
          : '';
  return toUserFacingErrorMessage(message, fallback);
}
