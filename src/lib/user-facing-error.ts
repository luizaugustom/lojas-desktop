import * as z from 'zod';

const DEFAULT_FALLBACK = 'Ocorreu um erro. Tente novamente.';

const PORTUGUESE_HINT =
  /[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ]|\b(não|nao|obrigat[oó]ri[oa]|inválid[oa]|invalido|encontrad[oa]|tente|erro|campo|deve|senha|usuário|usuario|sessão|sessao|permiss[aã]o|verifique|falha|arquivo)\b/i;

const ENGLISH_HINT =
  /\b(must|should|shall|cannot|can't|failed|failure|invalid|unauthorized|forbidden|required|unexpected|network error|bad request|not found|internal server|too many|refresh token|user not found|timeout|timed out|request failed)\b/i;

const EXACT_MESSAGES: Record<string, string> = {
  unauthorized: 'Não autorizado. Faça login novamente.',
  'forbidden resource': 'Você não tem permissão para realizar esta ação.',
  forbidden: 'Você não tem permissão para realizar esta ação.',
  'bad request': 'Dados inválidos. Verifique as informações e tente novamente.',
  'not found': 'Recurso não encontrado.',
  'internal server error': 'Erro interno. Tente novamente mais tarde.',
  'too many requests from this ip': 'Muitas requisições. Tente novamente em instantes.',
  'too many requests': 'Muitas requisições. Tente novamente em instantes.',
  'refresh token missing': 'Sessão não encontrada. Faça login novamente.',
  'invalid refresh token': 'Sessão inválida. Faça login novamente.',
  'refresh token revoked':
    'Sessão encerrada porque houve login em outro dispositivo. Faça login novamente.',
  'refresh token expired': 'Sessão expirada. Faça login novamente.',
  'user not found': 'Usuário não encontrado.',
  'network error': 'Não foi possível conectar ao servidor. Verifique sua conexão com a internet.',
  'failed to fetch': 'Não foi possível conectar ao servidor. Verifique sua conexão com a internet.',
  'invalid credentials': 'Credenciais inválidas.',
};

type PatternRule = {
  pattern: RegExp;
  replace: (match: RegExpMatchArray) => string;
};

const MESSAGE_PATTERNS: PatternRule[] = [
  {
    pattern: /^property (.+) should not exist$/i,
    replace: (m) => `O campo ${m[1]} não é permitido.`,
  },
  {
    pattern: /^(.+) should not be empty$/i,
    replace: (m) => `O campo ${m[1]} é obrigatório.`,
  },
  {
    pattern: /^(.+) must be a string$/i,
    replace: (m) => `O campo ${m[1]} deve ser um texto.`,
  },
  {
    pattern: /^(.+) must be an email$/i,
    replace: (m) => `O campo ${m[1]} deve ser um e-mail válido.`,
  },
  {
    pattern: /^(.+) must be a UUID$/i,
    replace: (m) => `O campo ${m[1]} deve ser um identificador válido.`,
  },
  {
    pattern: /^(.+) must be a number conforming to the specified constraints$/i,
    replace: (m) => `O campo ${m[1]} deve ser um número válido.`,
  },
  {
    pattern: /^(.+) must be longer than or equal to (\d+) characters$/i,
    replace: (m) => `O campo ${m[1]} deve ter no mínimo ${m[2]} caracteres.`,
  },
  {
    pattern: /^(.+) must be shorter than or equal to (\d+) characters$/i,
    replace: (m) => `O campo ${m[1]} deve ter no máximo ${m[2]} caracteres.`,
  },
  {
    pattern: /^request failed with status code \d+$/i,
    replace: () => 'Não foi possível concluir a solicitação. Tente novamente.',
  },
  {
    pattern: /timeout of \d+ms exceeded/i,
    replace: () => 'Tempo esgotado ao comunicar com o servidor. Tente novamente.',
  },
  {
    pattern: /^(permission denied|notallowederror)/i,
    replace: () => 'Permissão negada pelo navegador ou pelo sistema.',
  },
];

function looksPortuguese(message: string): boolean {
  return PORTUGUESE_HINT.test(message);
}

function looksEnglish(message: string): boolean {
  if (ENGLISH_HINT.test(message)) return true;
  if (looksPortuguese(message)) return false;
  const asciiOnly = /^[\x00-\x7F]+$/.test(message);
  const hasWords = /[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(message);
  return asciiOnly && hasWords;
}

function translateKnownMessage(message: string): string {
  const exact = EXACT_MESSAGES[message.trim().toLowerCase()];
  if (exact) return exact;

  for (const rule of MESSAGE_PATTERNS) {
    const match = message.match(rule.pattern);
    if (match) return rule.replace(match);
  }

  return message;
}

export function toUserFacingErrorMessage(
  raw: unknown,
  fallback: string = DEFAULT_FALLBACK,
): string {
  if (Array.isArray(raw)) {
    const translated = raw
      .map((item) => toUserFacingErrorMessage(item, fallback))
      .filter(Boolean);
    return translated.length > 0 ? translated.join(', ') : fallback;
  }

  if (typeof raw !== 'string') return fallback;

  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (trimmed.length > 500) return fallback;

  const parts = trimmed.split(/\s*,\s*/);
  if (parts.length > 1 && parts.every((part) => part.length > 0 && part.length < 200)) {
    return parts.map((part) => translateSingleMessage(part, fallback)).join(', ');
  }

  return translateSingleMessage(trimmed, fallback);
}

function translateSingleMessage(message: string, fallback: string): string {
  const translated = translateKnownMessage(message);
  if (translated !== message) return translated;

  if (looksPortuguese(translated) && !looksEnglish(translated)) {
    return translated;
  }

  if (looksEnglish(translated)) {
    return fallback;
  }

  return translated;
}

export function getApiErrorMessage(error: unknown, fallback: string = DEFAULT_FALLBACK): string {
  if (!error) return fallback;

  const axiosLike = error as {
    response?: { data?: { message?: unknown; error?: unknown } };
    message?: string;
  };

  const data = axiosLike.response?.data;
  if (data?.message) {
    return toUserFacingErrorMessage(data.message, fallback);
  }
  if (typeof data?.error === 'string') {
    return toUserFacingErrorMessage(data.error, fallback);
  }
  if (error instanceof Error) {
    return toUserFacingErrorMessage(error.message, fallback);
  }
  if (typeof axiosLike.message === 'string') {
    return toUserFacingErrorMessage(axiosLike.message, fallback);
  }

  return fallback;
}

export function sanitizeAxiosErrorData(data: unknown): void {
  if (!data || typeof data !== 'object' || (typeof Blob !== 'undefined' && data instanceof Blob)) {
    return;
  }

  const payload = data as { message?: unknown; error?: unknown };
  if (payload.message) {
    payload.message = toUserFacingErrorMessage(payload.message, DEFAULT_FALLBACK);
  }
  if (typeof payload.error === 'string') {
    payload.error = toUserFacingErrorMessage(payload.error, payload.error);
  }
}

export function isRefreshTokenRevoked(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  const payload = data as { code?: unknown; message?: unknown };
  if (payload.code === 'REFRESH_TOKEN_REVOKED') return true;
  const message = typeof payload.message === 'string' ? payload.message.toLowerCase() : '';
  return (
    message === 'refresh token revoked' ||
    message.includes('login em outro dispositivo') ||
    message.includes('sessão encerrada porque houve login')
  );
}

export function isRefreshSessionInvalid(data: unknown): boolean {
  if (isRefreshTokenRevoked(data)) return true;
  if (!data || typeof data !== 'object') return false;
  const payload = data as { message?: unknown };
  const message = typeof payload.message === 'string' ? payload.message.toLowerCase() : '';
  return (
    message.includes('invalid') ||
    message.includes('expired') ||
    message.includes('revoked') ||
    message.includes('inválid') ||
    message.includes('invalido') ||
    message.includes('expirad') ||
    message.includes('token inválido') ||
    message.includes('token invalido') ||
    message.includes('sessão inválida') ||
    message.includes('sessão expirada') ||
    message.includes('sessão não encontrada') ||
    message.includes('refresh token não encontrado')
  );
}

export function applyZodPortugueseErrorMap(): void {
  const customErrorMap: z.ZodErrorMap = (issue, ctx) => {
    switch (issue.code) {
      case z.ZodIssueCode.invalid_type:
        if (issue.received === 'undefined' || issue.received === 'null') {
          return { message: 'Campo obrigatório.' };
        }
        return { message: 'Tipo de valor inválido.' };
      case z.ZodIssueCode.invalid_string:
        if (issue.validation === 'email') return { message: 'Informe um e-mail válido.' };
        if (issue.validation === 'uuid') return { message: 'Identificador inválido.' };
        if (issue.validation === 'url') return { message: 'Informe uma URL válida.' };
        return { message: 'Texto inválido.' };
      case z.ZodIssueCode.too_small:
        if (issue.type === 'string') {
          return {
            message:
              issue.minimum === 1
                ? 'Campo obrigatório.'
                : `Deve ter no mínimo ${issue.minimum} caracteres.`,
          };
        }
        if (issue.type === 'number') {
          return { message: `Deve ser no mínimo ${issue.minimum}.` };
        }
        if (issue.type === 'array') {
          return { message: `Deve ter no mínimo ${issue.minimum} itens.` };
        }
        return { message: 'Valor abaixo do mínimo permitido.' };
      case z.ZodIssueCode.too_big:
        if (issue.type === 'string') {
          return { message: `Deve ter no máximo ${issue.maximum} caracteres.` };
        }
        if (issue.type === 'number') {
          return { message: `Deve ser no máximo ${issue.maximum}.` };
        }
        if (issue.type === 'array') {
          return { message: `Deve ter no máximo ${issue.maximum} itens.` };
        }
        return { message: 'Valor acima do máximo permitido.' };
      case z.ZodIssueCode.invalid_enum_value:
        return { message: 'Selecione uma opção válida.' };
      case z.ZodIssueCode.unrecognized_keys:
        return { message: 'Há campos não permitidos no formulário.' };
      case z.ZodIssueCode.invalid_date:
        return { message: 'Informe uma data válida.' };
      default:
        return { message: ctx.defaultError };
    }
  };

  z.setErrorMap(customErrorMap);
}
