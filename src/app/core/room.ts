/**
 * Lógica da sala no host, sem PeerJS: recebe mensagens e devolve o que enviar a quem.
 * O serviço Angular só liga isto ao PeerJS e ao localStorage.
 */
import { Deck, GameConfig, GameState, LobbyPlayer, PlayerId } from './types';
import { ClientMessage, HostMessage, LobbyEntry, PROTOCOL_VERSION } from './protocol';
import { accuse, chooseSolution, drawGame, endWithoutSolve, GameRuleError, guessWitness, playerWithRole, viewFor } from './game';
import { Rng, shuffle } from './rng';

export interface Outgoing {
  to: PlayerId | 'all';
  msg: HostMessage;
}

export interface RoomState {
  roomCode: string;
  hostId: PlayerId;
  /** Dados do anfitrião, guardados mesmo no modo observador para ele poder voltar a jogar. */
  host: LobbyPlayer;
  hostToken: string;
  /** false = anfitrião observador (hub): não entra no lobby nem no sorteio. */
  hostPlays: boolean;
  /** Jogadores na sala, na ordem de entrada. */
  lobby: LobbyPlayer[];
  /** token -> playerId; é o que permite voltar depois de recarregar a página. */
  tokens: Record<string, PlayerId>;
  connected: PlayerId[];
  config: GameConfig;
  game: GameState | null;
  /** Quem já foi Perito no rodízio atual, na ordem. */
  pastForensics: PlayerId[];
}

export function createRoom(roomCode: string, host: LobbyPlayer, hostToken: string, hostPlays = true): RoomState {
  return {
    roomCode,
    hostId: host.id,
    host,
    hostToken,
    hostPlays,
    lobby: hostPlays ? [host] : [],
    tokens: hostPlays ? { [hostToken]: host.id } : {},
    connected: hostPlays ? [host.id] : [],
    config: { useAccomplice: false, useWitness: false },
    game: null,
    pastForensics: [],
  };
}

function lobbyMsg(room: RoomState): HostMessage {
  const players: LobbyEntry[] = room.lobby.map(p => ({
    id: p.id,
    name: p.name,
    connected: room.connected.includes(p.id),
  }));
  return { v: PROTOCOL_VERSION, type: 'lobby', players, config: room.config, hostId: room.hostId };
}

function viewsForAll(room: RoomState): Outgoing[] {
  const g = room.game!;
  return g.players.map(p => ({ to: p.id, msg: { v: PROTOCOL_VERSION, type: 'view', view: viewFor(g, p.id) } }));
}

/**
 * Trata a entrada de um jogador. newId/newToken são gerados fora (crypto.randomUUID) para a função ficar pura.
 * Quem chega com partida em andamento fica na sala e entra na próxima partida.
 */
export function handleJoin(
  room: RoomState,
  msg: Extract<ClientMessage, { type: 'join' }>,
  newId: PlayerId,
  newToken: string,
): { room: RoomState; out: Outgoing[]; playerId: PlayerId } {
  const name = msg.name.trim();

  // Volta de quem recarregou a página: mesmo token, mesmo jogador, mesma mão.
  if (msg.token && room.tokens[msg.token]) {
    const id = room.tokens[msg.token];
    const next = { ...room, connected: room.connected.includes(id) ? room.connected : [...room.connected, id] };
    const out: Outgoing[] = [
      { to: id, msg: { v: 1, type: 'welcome', playerId: id, token: msg.token, roomCode: room.roomCode } },
      { to: 'all', msg: lobbyMsg(next) },
    ];
    if (next.game?.roles[id]) out.push({ to: id, msg: { v: 1, type: 'view', view: viewFor(next.game, id) } });
    return { room: next, out, playerId: id };
  }

  const taken = room.lobby.some(p => p.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'));
  if (taken) {
    return { room, out: [{ to: newId, msg: { v: 1, type: 'rejected', reason: 'name-taken' } }], playerId: newId };
  }

  const next: RoomState = {
    ...room,
    lobby: [...room.lobby, { id: newId, name }],
    tokens: { ...room.tokens, [newToken]: newId },
    connected: [...room.connected, newId],
  };
  const out: Outgoing[] = [
    { to: newId, msg: { v: 1, type: 'welcome', playerId: newId, token: newToken, roomCode: room.roomCode } },
    { to: 'all', msg: lobbyMsg(next) },
  ];
  if (room.game && room.game.phase !== 'ended') {
    out.push({ to: newId, msg: { v: 1, type: 'rejected', reason: 'game-in-progress' } });
  }
  return { room: next, out, playerId: newId };
}

export function handleDisconnect(room: RoomState, id: PlayerId): { room: RoomState; out: Outgoing[] } {
  const next = { ...room, connected: room.connected.filter(x => x !== id) };
  return { room: next, out: [{ to: 'all', msg: lobbyMsg(next) }] };
}

export function setConfig(room: RoomState, config: GameConfig): { room: RoomState; out: Outgoing[] } {
  const next = { ...room, config: { ...config } };
  return { room: next, out: [{ to: 'all', msg: lobbyMsg(next) }] };
}

function gameRunning(room: RoomState): boolean {
  return !!room.game && room.game.phase !== 'ended';
}

/** Liga ou desliga o anfitrião como jogador. Só fora de partida. */
export function setHostPlays(room: RoomState, plays: boolean): { room: RoomState; out: Outgoing[] } {
  if (gameRunning(room)) throw new GameRuleError('game-in-progress', 'Termine a partida antes de mudar o modo.');
  if (plays === room.hostPlays) return { room, out: [] };
  const h = room.host;
  let next: RoomState;
  if (plays) {
    if (room.lobby.some(p => p.name.toLocaleLowerCase('pt-BR') === h.name.toLocaleLowerCase('pt-BR'))) {
      throw new GameRuleError('name-taken', 'Já há um jogador com o nome do anfitrião.');
    }
    next = {
      ...room,
      hostPlays: true,
      lobby: [h, ...room.lobby],
      tokens: { ...room.tokens, [room.hostToken]: h.id },
      connected: [h.id, ...room.connected],
    };
  } else {
    const tokens = { ...room.tokens };
    delete tokens[room.hostToken];
    next = {
      ...room,
      hostPlays: false,
      lobby: room.lobby.filter(p => p.id !== h.id),
      tokens,
      connected: room.connected.filter(id => id !== h.id),
    };
  }
  return { room: next, out: [{ to: 'all', msg: lobbyMsg(next) }] };
}

/** Tira um jogador da sala (lobby ou entre partidas). O token dele deixa de valer. */
export function removePlayer(room: RoomState, id: PlayerId): { room: RoomState; out: Outgoing[] } {
  if (id === room.hostId) throw new GameRuleError('cannot-remove-host', 'O anfitrião não pode ser removido.');
  if (gameRunning(room) && room.game!.roles[id]) {
    throw new GameRuleError('game-in-progress', 'Esse jogador está na partida em andamento.');
  }
  const tokens = Object.fromEntries(Object.entries(room.tokens).filter(([, pid]) => pid !== id));
  const next: RoomState = {
    ...room,
    lobby: room.lobby.filter(p => p.id !== id),
    connected: room.connected.filter(x => x !== id),
    tokens,
  };
  return { room: next, out: [{ to: id, msg: { v: 1, type: 'kicked' } }, { to: 'all', msg: lobbyMsg(next) }] };
}

/** O anfitrião encerra a partida por tempo esgotado (o Assassino vence). */
export function hostEndGame(room: RoomState): { room: RoomState; out: Outgoing[] } {
  if (!room.game) throw new GameRuleError('no-game', 'Nenhuma partida em andamento.');
  const next = { ...room, game: endWithoutSolve(room.game) };
  return { room: next, out: viewsForAll(next) };
}

/**
 * Quem pode ser o próximo Perito. Só repete depois que todos os presentes já foram;
 * aí o rodízio recomeça, sem a mesma pessoa duas vezes seguidas.
 */
export function forensicCandidates(present: PlayerId[], past: PlayerId[]): { ids: PlayerId[]; restarted: boolean } {
  const fresh = present.filter(id => !past.includes(id));
  if (fresh.length) return { ids: fresh, restarted: false };
  return { ids: present.filter(id => id !== past.at(-1)), restarted: true };
}

/** Só o host chama. Joga com quem está conectado agora. */
export function startGame(room: RoomState, deck: Deck, rng: Rng): { room: RoomState; out: Outgoing[] } {
  const players = room.lobby.filter(p => room.connected.includes(p.id));
  let config = room.config;
  let past = room.pastForensics;
  if (config.rotateForensic !== false && !config.forensicId && players.length) {
    const c = forensicCandidates(players.map(p => p.id), past);
    config = { ...config, forensicId: shuffle(c.ids, rng)[0] };
    if (c.restarted) past = [];
  }
  const game = drawGame(players, config, deck, rng);
  const forensic = playerWithRole(game, 'forensic')!;
  const next = { ...room, game, pastForensics: [...past.filter(id => id !== forensic), forensic] };
  return { room: next, out: viewsForAll(next) };
}

/** Mensagens de jogo vindas de um jogador. Erros de regra viram mensagem "error" só para ele. */
export function handleGameMessage(
  room: RoomState,
  from: PlayerId,
  msg: ClientMessage,
): { room: RoomState; out: Outgoing[] } {
  if (msg.type === 'ping') return { room, out: [{ to: from, msg: { v: 1, type: 'pong' } }] };
  if (!room.game) return { room, out: [errorTo(from, 'no-game', 'Nenhuma partida em andamento.')] };
  try {
    switch (msg.type) {
      case 'choose-solution': {
        const game = chooseSolution(room.game, from, msg.solution);
        const next = { ...room, game };
        return { room: next, out: viewsForAll(next) };
      }
      case 'accuse': {
        const r = accuse(room.game, from, msg.targetId, msg.pick);
        const next = { ...room, game: r.state };
        return {
          room: next,
          out: [
            { to: 'all', msg: { v: 1, type: 'accusation', accuserId: from, targetId: msg.targetId, pick: msg.pick, correct: r.correct } },
            ...viewsForAll(next),
          ],
        };
      }
      case 'guess-witness': {
        const game = guessWitness(room.game, from, msg.guessId);
        const next = { ...room, game };
        return { room: next, out: viewsForAll(next) };
      }
      case 'end-time-up': {
        if (room.game.roles[from] !== 'forensic') {
          throw new GameRuleError('not-forensic', 'Só o Perito encerra a partida.');
        }
        const next = { ...room, game: endWithoutSolve(room.game) };
        return { room: next, out: viewsForAll(next) };
      }
      default:
        return { room, out: [errorTo(from, 'bad-message', 'Mensagem fora de hora.')] };
    }
  } catch (e) {
    if (e instanceof GameRuleError) return { room, out: [errorTo(from, e.code, e.message)] };
    throw e;
  }
}

function errorTo(to: PlayerId, code: string, message: string): Outgoing {
  return { to, msg: { v: 1, type: 'error', code, message } };
}

/** Serializa para o localStorage do host. Se a aba do host fechar, ele reabre e a sala volta igual. */
export function serializeRoom(room: RoomState): string {
  return JSON.stringify({ version: 1, savedAt: Date.now(), room });
}

export function restoreRoom(raw: string | null, maxAgeMs = 6 * 60 * 60 * 1000): RoomState | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as { version: number; savedAt: number; room: RoomState };
    if (data.version !== 1 || Date.now() - data.savedAt > maxAgeMs) return null;
    const r = data.room;
    // Salas salvas antes do modo observador: o anfitrião jogava.
    const hostPlays = r.hostPlays ?? true;
    const host = r.host ?? r.lobby.find(p => p.id === r.hostId) ?? { id: r.hostId, name: 'Anfitrião' };
    const hostToken = r.hostToken ?? Object.keys(r.tokens).find(t => r.tokens[t] === r.hostId) ?? '';
    // Salas salvas antes do rodízio: conta ao menos o Perito da última partida.
    const last = r.game ? playerWithRole(r.game, 'forensic') : undefined;
    const pastForensics = r.pastForensics ?? (last ? [last] : []);
    return { ...r, host, hostToken, hostPlays, pastForensics, connected: hostPlays ? [r.hostId] : [] };
  } catch {
    return null;
  }
}
