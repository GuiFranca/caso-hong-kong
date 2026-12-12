/**
 * Lógica da sala no host, sem PeerJS: recebe mensagens e devolve o que enviar a quem.
 * O serviço Angular só liga isto ao PeerJS e ao localStorage.
 */
import { Deck, GameConfig, GameState, LobbyPlayer, PlayerId } from './types';
import { ClientMessage, HostMessage, LobbyEntry, PROTOCOL_VERSION } from './protocol';
import { accuse, chooseSolution, drawGame, GameRuleError, guessWitness, viewFor } from './game';
import { Rng } from './rng';

export interface Outgoing {
  to: PlayerId | 'all';
  msg: HostMessage;
}

export interface RoomState {
  roomCode: string;
  hostId: PlayerId;
  /** Jogadores na sala, na ordem de entrada. */
  lobby: LobbyPlayer[];
  /** token -> playerId; é o que permite voltar depois de recarregar a página. */
  tokens: Record<string, PlayerId>;
  connected: PlayerId[];
  config: GameConfig;
  game: GameState | null;
}

export function createRoom(roomCode: string, host: LobbyPlayer, hostToken: string): RoomState {
  return {
    roomCode,
    hostId: host.id,
    lobby: [host],
    tokens: { [hostToken]: host.id },
    connected: [host.id],
    config: { useAccomplice: false, useWitness: false },
    game: null,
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

/** Só o host chama. Joga com quem está conectado agora. */
export function startGame(room: RoomState, deck: Deck, rng: Rng): { room: RoomState; out: Outgoing[] } {
  const players = room.lobby.filter(p => room.connected.includes(p.id));
  const game = drawGame(players, room.config, deck, rng);
  const next = { ...room, game };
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
    return { ...data.room, connected: [data.room.hostId] };
  } catch {
    return null;
  }
}
