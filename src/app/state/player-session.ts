import { Injectable, signal } from '@angular/core';
import { PlayerStatus, PlayerTransport } from '../net/player-transport';
import { ClientMessage, HostMessage, LobbyEntry, PROTOCOL_VERSION } from '../core/protocol';
import { AccusationRecord, GameConfig, PlayerId, PlayerView, Solution } from '../core/types';
import { KEYS, readJson, writeJson } from './storage';

interface SavedSession {
  token: string;
  playerId: PlayerId;
  name: string;
}

const PING_EVERY_MS = 5000;
/** Sem resposta do anfitrião por este tempo, a conexão é refeita. */
const HOST_SILENCE_MS = 15_000;

export interface LobbyInfo {
  players: LobbyEntry[];
  config: GameConfig;
  hostId: PlayerId;
}

/** Sessão do jogador: conecta ao anfitrião, guarda o token e expõe o que chega em signals. */
@Injectable({ providedIn: 'root' })
export class PlayerSessionService {
  readonly status = signal<PlayerStatus>('connecting');
  readonly playerId = signal<PlayerId | null>(null);
  readonly lobby = signal<LobbyInfo | null>(null);
  readonly view = signal<PlayerView | null>(null);
  /** Motivo de recusa (nome repetido, partida em andamento...). */
  readonly rejected = signal<string | null>(null);
  readonly kicked = signal(false);
  readonly error = signal<string | null>(null);
  /** Última acusação anunciada, para o aviso na tela. */
  readonly lastAccusation = signal<AccusationRecord | null>(null);

  private transport?: PlayerTransport<HostMessage, ClientMessage>;
  private code = '';
  private name = '';
  private lastHeard = 0;
  private pinger?: ReturnType<typeof setInterval>;

  static savedName(): string {
    return localStorage.getItem(KEYS.playerName) ?? '';
  }

  static saved(code: string): SavedSession | null {
    return readJson<SavedSession>(KEYS.playerSession(code));
  }

  connect(code: string, name: string): void {
    this.leave();
    this.code = code;
    this.name = name.trim();
    localStorage.setItem(KEYS.playerName, this.name);
    this.kicked.set(false);
    this.rejected.set(null);
    this.playerId.set(PlayerSessionService.saved(code)?.playerId ?? null);

    const t = new PlayerTransport<HostMessage, ClientMessage>(code, {
      onStatus: (s) => this.status.set(s),
      onMessage: (m) => this.receive(m),
    });
    t.helloFactory = () => ({
      v: PROTOCOL_VERSION,
      type: 'join',
      name: this.name,
      token: PlayerSessionService.saved(this.code)?.token,
    });
    this.transport = t;
    this.lastHeard = Date.now();
    void t.start();
    this.pinger = setInterval(() => this.heartbeat(), PING_EVERY_MS);
  }

  /** Tenta de novo com outro nome (depois de "nome repetido"). */
  rename(name: string): void {
    this.name = name.trim();
    localStorage.setItem(KEYS.playerName, this.name);
    this.rejected.set(null);
    this.transport?.send({ v: PROTOCOL_VERSION, type: 'join', name: this.name });
  }

  leave(): void {
    clearInterval(this.pinger);
    this.transport?.destroy();
    this.transport = undefined;
    this.view.set(null);
    this.lobby.set(null);
  }

  /** Sai da sala de vez: esquece o token deste aparelho. */
  forget(): void {
    if (this.code) localStorage.removeItem(KEYS.playerSession(this.code));
    this.leave();
  }

  chooseSolution(solution: Solution): void {
    this.send({ v: PROTOCOL_VERSION, type: 'choose-solution', solution });
  }

  accuse(targetId: PlayerId, pick: Solution): void {
    this.send({ v: PROTOCOL_VERSION, type: 'accuse', targetId, pick });
  }

  guessWitness(guessId: PlayerId): void {
    this.send({ v: PROTOCOL_VERSION, type: 'guess-witness', guessId });
  }

  endTimeUp(): void {
    this.send({ v: PROTOCOL_VERSION, type: 'end-time-up' });
  }

  private send(msg: ClientMessage): void {
    if (!this.transport?.send(msg)) this.error.set('Sem conexão com o anfitrião. Tente de novo em instantes.');
  }

  private heartbeat(): void {
    if (!this.transport?.connected) return;
    if (Date.now() - this.lastHeard > HOST_SILENCE_MS) {
      this.lastHeard = Date.now();
      this.transport.forceReconnect();
      return;
    }
    this.transport.send({ v: PROTOCOL_VERSION, type: 'ping' });
  }

  private receive(m: HostMessage): void {
    this.lastHeard = Date.now();
    switch (m.type) {
      case 'welcome':
        writeJson(KEYS.playerSession(this.code), { token: m.token, playerId: m.playerId, name: this.name });
        this.playerId.set(m.playerId);
        this.rejected.set(null);
        break;
      case 'lobby':
        this.lobby.set({ players: m.players, config: m.config, hostId: m.hostId });
        // Partida nova sem mim (ex.: entrei atrasado) ou fim de rodada: a visão antiga some.
        break;
      case 'view':
        this.view.set(m.view);
        if (this.rejected() === 'game-in-progress') this.rejected.set(null);
        break;
      case 'accusation':
        this.lastAccusation.set({ accuserId: m.accuserId, targetId: m.targetId, pick: m.pick, correct: m.correct });
        break;
      case 'error':
        this.error.set(m.message);
        break;
      case 'rejected':
        this.rejected.set(m.reason);
        break;
      case 'kicked':
        this.kicked.set(true);
        this.forget();
        break;
      case 'pong':
        break;
    }
  }
}
