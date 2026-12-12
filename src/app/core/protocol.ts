/**
 * Mensagens entre o celular do anfitrião (host) e os jogadores, por DataConnection do PeerJS.
 * Toda mensagem tem "v" (versão do protocolo) para você poder evoluir sem quebrar celulares com aba antiga.
 */
import { GameConfig, PlayerId, PlayerView, Solution } from './types';

export const PROTOCOL_VERSION = 1;

// ---------- Jogador -> Host ----------
export type ClientMessage =
  /** Entrar na sala. "token" vem do localStorage do jogador; com ele o host reconhece quem recarregou a página. */
  | { v: 1; type: 'join'; name: string; token?: string }
  /** Só o Assassino, na fase "crime". */
  | { v: 1; type: 'choose-solution'; solution: Solution }
  | { v: 1; type: 'accuse'; targetId: PlayerId; pick: Solution }
  /** Só o Assassino, na fase "witness-guess". */
  | { v: 1; type: 'guess-witness'; guessId: PlayerId }
  /** Só o Perito: ninguém acertou até o fim da 3ª rodada. */
  | { v: 1; type: 'end-time-up' }
  | { v: 1; type: 'ping' };

// ---------- Host -> Jogador ----------
export interface LobbyEntry {
  id: PlayerId;
  name: string;
  connected: boolean;
}

export type RejectReason =
  | 'name-taken'
  | 'game-in-progress' // entra na próxima partida, como espectador até lá
  | 'room-full'
  | 'bad-version';

export type HostMessage =
  | { v: 1; type: 'welcome'; playerId: PlayerId; token: string; roomCode: string }
  | { v: 1; type: 'lobby'; players: LobbyEntry[]; config: GameConfig; hostId: PlayerId }
  /** A visão pessoal do jogador. O host reenvia sempre que algo muda. */
  | { v: 1; type: 'view'; view: PlayerView }
  | { v: 1; type: 'accusation'; accuserId: PlayerId; targetId: PlayerId; pick: Solution; correct: boolean }
  | { v: 1; type: 'error'; code: string; message: string }
  | { v: 1; type: 'rejected'; reason: RejectReason }
  /** O anfitrião removeu este jogador da sala; o token deixa de valer. */
  | { v: 1; type: 'kicked' }
  | { v: 1; type: 'pong' };

export function isClientMessage(x: unknown): x is ClientMessage {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as { v?: unknown; type?: unknown };
  if (m.v !== PROTOCOL_VERSION || typeof m.type !== 'string') return false;
  switch (m.type) {
    case 'join': {
      const j = x as { name?: unknown; token?: unknown };
      return typeof j.name === 'string' && j.name.trim().length > 0 && j.name.length <= 30
        && (j.token === undefined || typeof j.token === 'string');
    }
    case 'choose-solution':
      return isSolution((x as { solution?: unknown }).solution);
    case 'accuse': {
      const a = x as { targetId?: unknown; pick?: unknown };
      return typeof a.targetId === 'string' && isSolution(a.pick);
    }
    case 'guess-witness':
      return typeof (x as { guessId?: unknown }).guessId === 'string';
    case 'end-time-up':
    case 'ping':
      return true;
    default:
      return false;
  }
}

function isSolution(s: unknown): s is Solution {
  if (typeof s !== 'object' || s === null) return false;
  const o = s as { meansId?: unknown; clueId?: unknown };
  return typeof o.meansId === 'string' && typeof o.clueId === 'string';
}
