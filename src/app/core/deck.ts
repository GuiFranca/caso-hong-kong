import { Deck } from './types';

export interface CardList {
  means: string[];
  clues: string[];
}

/** Gera ids estáveis a partir da sua lista de nomes (M-001..., P-001...). */
export function deckFromNames(list: CardList): Deck {
  const clean = (xs: string[]) => xs.map(s => s.trim()).filter(Boolean);
  const pad = (i: number) => String(i + 1).padStart(3, '0');
  return {
    means: clean(list.means).map((name, i) => ({ id: `M-${pad(i)}`, name })),
    clues: clean(list.clues).map((name, i) => ({ id: `P-${pad(i)}`, name })),
  };
}
