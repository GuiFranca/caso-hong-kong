import {
  Card, Deck, GameConfig, GameState, Hand, LobbyPlayer, PlayerId, PlayerView, PublicSeat, PublicView, Role, Solution,
} from './types';
import { Rng, shuffle } from './rng';

export const MIN_PLAYERS = 4;
export const DEFAULT_CARDS_PER_TYPE = 4;
/** No manual, Cúmplice e Testemunha só a partir de 6 jogadores. */
export const MIN_PLAYERS_FOR_ACCOMPLICE = 6;

export class GameRuleError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'GameRuleError';
  }
}

/** Maior número de jogadores que o baralho comporta (o Perito não recebe cartas). */
export function maxPlayersForDeck(deck: Deck, cardsPerType = DEFAULT_CARDS_PER_TYPE): number {
  const holders = Math.min(
    Math.floor(deck.means.length / cardsPerType),
    Math.floor(deck.clues.length / cardsPerType),
  );
  return holders + 1;
}

/** Valida a configuração antes do sorteio. Lança GameRuleError com código estável para a UI traduzir. */
export function validateSetup(players: LobbyPlayer[], config: GameConfig, deck: Deck): void {
  const n = players.length;
  const per = config.cardsPerType ?? DEFAULT_CARDS_PER_TYPE;
  if (n < MIN_PLAYERS) {
    throw new GameRuleError('too-few-players', `São precisos pelo menos ${MIN_PLAYERS} jogadores.`);
  }
  const max = usesCards(config) ? maxPlayersForDeck(deck, per) : Infinity;
  if (n > max) {
    throw new GameRuleError('deck-too-small', `O baralho só comporta ${max} jogadores com ${per}+${per} cartas.`);
  }
  if (new Set(players.map(p => p.id)).size !== n) {
    throw new GameRuleError('duplicate-player', 'Há jogadores com o mesmo id.');
  }
  if (config.useAccomplice && n < MIN_PLAYERS_FOR_ACCOMPLICE) {
    throw new GameRuleError('accomplice-needs-6', 'O Cúmplice só entra com 6 ou mais jogadores.');
  }
  if (config.useWitness && !config.useAccomplice) {
    throw new GameRuleError('witness-needs-accomplice', 'A Testemunha só entra se houver Cúmplice.');
  }
  if (config.forensicId && !players.some(p => p.id === config.forensicId)) {
    throw new GameRuleError('unknown-forensic', 'O Perito escolhido não está na sala.');
  }
  const ids = [...deck.means, ...deck.clues].map(c => c.id);
  if (new Set(ids).size !== ids.length) {
    throw new GameRuleError('duplicate-card', 'Há cartas com o mesmo id no baralho.');
  }
}

/** Sorteia papéis e distribui as cartas. Função pura: mesma semente, mesmo resultado. */
export function drawGame(players: LobbyPlayer[], config: GameConfig, deck: Deck, rng: Rng): GameState {
  validateSetup(players, config, deck);
  const per = config.cardsPerType ?? DEFAULT_CARDS_PER_TYPE;

  const shuffled = shuffle(players, rng);
  const forensic = config.forensicId
    ? players.find(p => p.id === config.forensicId)!
    : shuffled[0];
  const others = shuffled.filter(p => p.id !== forensic.id);

  const specials: Role[] = ['murderer'];
  if (config.useAccomplice) specials.push('accomplice');
  if (config.useWitness) specials.push('witness');

  const roles: Record<PlayerId, Role> = { [forensic.id]: 'forensic' };
  others.forEach((p, i) => {
    roles[p.id] = i < specials.length ? specials[i] : 'investigator';
  });

  const hands: Record<PlayerId, Hand> = {};
  if (usesCards(config)) {
    const means = shuffle(deck.means, rng);
    const clues = shuffle(deck.clues, rng);
    // Distribui na ordem da sala, não na ordem do sorteio, para a posição na mesa não revelar nada.
    players
      .filter(p => p.id !== forensic.id)
      .forEach((p, i) => {
        hands[p.id] = {
          means: means.slice(i * per, (i + 1) * per),
          clues: clues.slice(i * per, (i + 1) * per),
        };
      });
  }

  return {
    // Só papéis: o crime é escolhido nas cartas físicas, então a partida já começa na investigação.
    phase: usesCards(config) ? 'crime' : 'investigation',
    players: players.slice(),
    config: { ...config },
    roles,
    hands,
    solution: null,
    badgesUsed: [],
    accusations: [],
    winner: null,
    endReason: null,
  };
}

/** O app cuida das cartas? (false = só papéis; cartas na mesa física) */
export function usesCards(config: GameConfig): boolean {
  return config.withCards !== false;
}

export function playerWithRole(state: GameState, role: Role): PlayerId | undefined {
  return Object.keys(state.roles).find(id => state.roles[id] === role);
}

/** O Assassino escolhe 1 Meio e 1 Pista da própria mão. */
export function chooseSolution(state: GameState, playerId: PlayerId, solution: Solution): GameState {
  if (!usesCards(state.config)) throw new GameRuleError('no-cards', 'As cartas estão na mesa física.');
  if (state.phase !== 'crime') throw new GameRuleError('wrong-phase', 'A solução já foi escolhida.');
  if (state.roles[playerId] !== 'murderer') throw new GameRuleError('not-murderer', 'Só o Assassino escolhe.');
  const hand = state.hands[playerId];
  if (!hand.means.some(c => c.id === solution.meansId) || !hand.clues.some(c => c.id === solution.clueId)) {
    throw new GameRuleError('card-not-in-hand', 'As cartas escolhidas precisam estar na mão do Assassino.');
  }
  return { ...state, phase: 'investigation', solution: { ...solution } };
}

export interface AccusationResult {
  state: GameState;
  correct: boolean;
}

/**
 * Acusação: aponta 1 Meio e 1 Pista na frente de outro jogador. Cada um tem 1 crachá.
 * Assassino e Cúmplice também podem acusar (para disfarçar); a acusação deles nunca acerta o próprio crime.
 */
export function accuse(
  state: GameState,
  accuserId: PlayerId,
  targetId: PlayerId,
  pick: Solution,
): AccusationResult {
  if (!usesCards(state.config)) throw new GameRuleError('no-cards', 'As acusações são feitas na mesa física.');
  if (state.phase !== 'investigation') throw new GameRuleError('wrong-phase', 'Não é hora de acusar.');
  if (state.roles[accuserId] === 'forensic') throw new GameRuleError('forensic-cannot-accuse', 'O Perito não acusa.');
  if (state.badgesUsed.includes(accuserId)) throw new GameRuleError('badge-used', 'Esse jogador já usou o crachá.');
  if (accuserId === targetId) throw new GameRuleError('self-accusation', 'Não dá para acusar a si mesmo.');
  const hand = state.hands[targetId];
  if (!hand) throw new GameRuleError('bad-target', 'Esse jogador não tem cartas.');
  if (!hand.means.some(c => c.id === pick.meansId) || !hand.clues.some(c => c.id === pick.clueId)) {
    throw new GameRuleError('card-not-in-hand', 'As cartas apontadas precisam estar na frente do acusado.');
  }

  const sol = state.solution!;
  const correct =
    state.roles[targetId] === 'murderer' && pick.meansId === sol.meansId && pick.clueId === sol.clueId;
  const badgesUsed = [...state.badgesUsed, accuserId];
  const accusations = [...(state.accusations ?? []), { accuserId, targetId, pick: { ...pick }, correct }];

  if (!correct) return { state: { ...state, badgesUsed, accusations }, correct };

  if (state.config.useWitness) {
    return { state: { ...state, badgesUsed, accusations, phase: 'witness-guess' }, correct };
  }
  return {
    state: { ...state, badgesUsed, accusations, phase: 'ended', winner: 'investigators', endReason: 'murderer-caught' },
    correct,
  };
}

/** Com Testemunha: o Assassino (combinando com o Cúmplice) aponta quem acha que é a Testemunha. */
export function guessWitness(state: GameState, murdererId: PlayerId, guessId: PlayerId): GameState {
  if (state.phase !== 'witness-guess') throw new GameRuleError('wrong-phase', 'Não é hora de achar a Testemunha.');
  if (state.roles[murdererId] !== 'murderer') throw new GameRuleError('not-murderer', 'Só o Assassino aponta.');
  const hit = state.roles[guessId] === 'witness';
  return {
    ...state,
    phase: 'ended',
    winner: hit ? 'murderer' : 'investigators',
    endReason: hit ? 'witness-found' : 'murderer-caught',
  };
}

/** O Perito encerra a partida se ninguém acertou até o fim da 3ª rodada. */
export function endWithoutSolve(state: GameState): GameState {
  if (state.phase === 'ended') throw new GameRuleError('wrong-phase', 'A partida já terminou.');
  // Só papéis: o resultado foi decidido na mesa; o app só encerra e revela os papéis.
  if (!usesCards(state.config)) return { ...state, phase: 'ended', winner: null, endReason: 'round-over' };
  // Encerrada antes de haver crime: ninguém venceu.
  if (state.phase === 'crime') return { ...state, phase: 'ended', winner: null, endReason: 'cancelled' };
  return { ...state, phase: 'ended', winner: 'murderer', endReason: 'time-up' };
}

/** Monta o que um jogador pode ver. É isto que o anfitrião envia; nunca envie o GameState. */
export function viewFor(state: GameState, playerId: PlayerId): PlayerView {
  const role = state.roles[playerId];
  if (!role) throw new GameRuleError('unknown-player', 'Jogador fora da partida.');
  const byId = new Map(state.players.map(p => [p.id, p] as const));

  const view: PlayerView = {
    you: playerId,
    role,
    phase: state.phase,
    table: publicTable(state),
    canAccuse:
      usesCards(state.config) && state.phase === 'investigation' && role !== 'forensic'
      && !state.badgesUsed.includes(playerId),
    accusations: (state.accusations ?? []).slice(),
    winner: state.winner,
    endReason: state.endReason,
  };

  const murderer = playerWithRole(state, 'murderer');
  const accomplice = playerWithRole(state, 'accomplice');

  if (role === 'forensic' || state.phase === 'ended') {
    view.allRoles = { ...state.roles };
    view.solution = state.solution;
  }
  if (role === 'murderer' && accomplice) view.partnerIds = [accomplice];
  if (role === 'accomplice' && murderer) view.partnerIds = [murderer];
  if (role === 'murderer' || role === 'accomplice') view.solution = state.solution;
  if (role === 'witness' && murderer && accomplice) {
    view.suspectIds = [murderer, accomplice].sort((a, b) =>
      (byId.get(a)!.name).localeCompare(byId.get(b)!.name, 'pt-BR'),
    );
  }
  return view;
}

function publicTable(state: GameState): PublicSeat[] {
  return state.players.map(p => ({
    id: p.id,
    name: p.name,
    isForensic: state.roles[p.id] === 'forensic',
    badgeUsed: state.badgesUsed.includes(p.id),
    hand: state.hands[p.id] ?? null,
  }));
}

/** Visão de quem não joga (anfitrião observador): mesa e acusações; papéis e solução só no fim. */
export function publicView(state: GameState): PublicView {
  const v: PublicView = {
    phase: state.phase,
    table: publicTable(state),
    accusations: (state.accusations ?? []).slice(),
    winner: state.winner,
    endReason: state.endReason,
  };
  if (state.phase === 'ended') {
    v.allRoles = { ...state.roles };
    v.solution = state.solution;
  }
  return v;
}

export function cardName(state: GameState, id: string): string | undefined {
  for (const h of Object.values(state.hands)) {
    const c: Card | undefined = [...h.means, ...h.clues].find(x => x.id === id);
    if (c) return c.name;
  }
  return undefined;
}
