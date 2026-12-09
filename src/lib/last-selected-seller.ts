const STORAGE_KEY_PREFIX = 'lastCheckoutSellerId';

function storageKey(companyId: string): string {
  return `${STORAGE_KEY_PREFIX}:${companyId}`;
}

export function getLastSelectedSellerId(companyId?: string | null): string | null {
  if (typeof window === 'undefined' || !companyId) return null;

  try {
    return localStorage.getItem(storageKey(companyId));
  } catch {
    return null;
  }
}

export function setLastSelectedSellerId(companyId: string | null | undefined, sellerId: string): void {
  if (typeof window === 'undefined' || !companyId || !sellerId) return;

  try {
    localStorage.setItem(storageKey(companyId), sellerId);
  } catch (error) {
    console.error('Erro ao salvar último vendedor selecionado:', error);
  }
}
