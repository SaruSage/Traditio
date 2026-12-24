export type UtoVariant = 'simples' | 'composto';
export type TranslationDirection = 'uto-to-pt' | 'pt-to-uto';

export interface TranslationHistoryItem {
  id: string;
  sourceText: string;
  translatedText: string;
  direction: TranslationDirection;
  utoVariant: UtoVariant;
  timestamp: number;
}

const HISTORY_STORAGE_KEY = 'traditio_translator_history_v1';
const MAX_HISTORY_ITEMS = 10;

export function getUtoLabel(variant: UtoVariant): string {
  return variant === 'simples' ? 'Uto Simples' : 'Uto Composto';
}

/**
 * Ponto de integração futuro para o dicionário e gramática interativa da língua Uto.
 * Por enquanto mantém uma resposta estruturada para testar a interface e o histórico.
 */
export function translateUtoText(
  text: string,
  direction: TranslationDirection,
  utoVariant: UtoVariant,
): string {
  const trimmed = text.trim();
  if (!trimmed) return '';

  const targetName =
    direction === 'uto-to-pt' ? 'Português' : getUtoLabel(utoVariant);

  return `[Tradução em ${targetName} em breve] ${trimmed}`;
}

export function loadTranslationHistory(): TranslationHistoryItem[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function saveTranslationHistory(items: TranslationHistoryItem[]): void {
  try {
    window.localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS)),
    );
  } catch {
    // Ignore storage quota errors silently
  }
}

export function pushTranslationHistory(
  current: TranslationHistoryItem[],
  entry: Omit<TranslationHistoryItem, 'id' | 'timestamp'>,
): TranslationHistoryItem[] {
  const trimmedSource = entry.sourceText.trim();
  if (!trimmedSource) return current;

  // Deduplicate identical consecutive/previous entry with same direction & variant
  const filtered = current.filter(
    (item) =>
      !(
        item.sourceText.toLowerCase() === trimmedSource.toLowerCase() &&
        item.direction === entry.direction &&
        item.utoVariant === entry.utoVariant
      ),
  );

  const next: TranslationHistoryItem[] = [
    {
      ...entry,
      sourceText: trimmedSource,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
    },
    ...filtered,
  ].slice(0, MAX_HISTORY_ITEMS);

  saveTranslationHistory(next);
  return next;
}
