/**
 * Núcleo do sorteio do Deception (v1: celular do anfitrião como servidor).
 * Sem dependência de Angular nem de PeerJS: só tipos e funções puras.
 */

export type Role =
  | 'forensic'     // Perito Forense
  | 'murderer'     // Assassino
  | 'accomplice'   // Cúmplice (opcional, 6+ jogadores)
  | 'witness'      // Testemunha (opcional, só com Cúmplice)
  | 'investigator';// Investigador

export type PlayerId = string;

export interface Card {
  id: string;   // ex.: "M-07", "P-112"
  name: string; // texto digitado por você, sem arte do jogo
}

export interface Deck {
  means: Card[]; // cartas de Meio
  clues: Card[]; // cartas de Pista
}

export interface LobbyPlayer {
  id: PlayerId;
  name: string;
}

export interface GameConfig {
  /** Se definido, esse jogador é o Perito; senão, o Perito é sorteado. */
  forensicId?: PlayerId;
  /** Ninguém repete como Perito até todos terem sido. Ligado, a não ser que seja false. */
  rotateForensic?: boolean;
  useAccomplice: boolean;
  useWitness: boolean;
  /** Cartas de cada tipo por jogador. Manual: 4. */
  cardsPerType?: number;
  /**
   * false = só papéis: as cartas de Meio e Pista, o crime e as acusações ficam na mesa física.
   * Padrão: true (o app sorteia e distribui as cartas).
   */
  withCards?: boolean;
}

export interface Hand {
  means: Card[];
  clues: Card[];
}

export interface Solution {
  meansId: string;
  clueId: string;
}

export type Phase = 'crime' | 'investigation' | 'witness-guess' | 'ended';

export type Winner = 'investigators' | 'murderer';

/** Acusações são públicas na mesa (todo mundo vê quem acusou quem e com quais cartas). */
export interface AccusationRecord {
  accuserId: PlayerId;
  targetId: PlayerId;
  pick: Solution;
  correct: boolean;
}

export interface GameState {
  phase: Phase;
  players: LobbyPlayer[];
  config: GameConfig;
  roles: Record<PlayerId, Role>;
  /** O Perito não recebe cartas. */
  hands: Record<PlayerId, Hand>;
  solution: Solution | null;
  /** Quem já usou o crachá (1 acusação por jogador). */
  badgesUsed: PlayerId[];
  /** Histórico público das acusações, na ordem em que aconteceram. */
  accusations: AccusationRecord[];
  winner: Winner | null;
  endReason: string | null;
}

/** As mãos são públicas na mesa, como no jogo físico. Os papéis não. */
export interface PublicSeat {
  id: PlayerId;
  name: string;
  isForensic: boolean;
  badgeUsed: boolean;
  hand: Hand | null;
}

/** O que um jogador recebe do anfitrião. Nunca contém o papel dos outros, salvo o que a regra permite. */
export interface PlayerView {
  you: PlayerId;
  role: Role;
  phase: Phase;
  table: PublicSeat[];
  /** Assassino e Cúmplice veem um ao outro. */
  partnerIds?: PlayerId[];
  /** Testemunha vê Assassino e Cúmplice, sem saber quem é quem (ordem por nome). */
  suspectIds?: PlayerId[];
  /** Só o Perito recebe todos os papéis. */
  allRoles?: Record<PlayerId, Role>;
  /** Perito, Assassino e Cúmplice conhecem a solução depois da escolha. */
  solution?: Solution | null;
  canAccuse: boolean;
  accusations: AccusationRecord[];
  winner: Winner | null;
  endReason: string | null;
}

/** O que qualquer pessoa na mesa pode ver (tela do anfitrião observador). Papéis e solução só no fim. */
export interface PublicView {
  phase: Phase;
  table: PublicSeat[];
  accusations: AccusationRecord[];
  winner: Winner | null;
  endReason: string | null;
  allRoles?: Record<PlayerId, Role>;
  solution?: Solution | null;
}
