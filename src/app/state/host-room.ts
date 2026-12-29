import { Injectable, computed, signal } from '@angular/core';
import { HostStatus, HostTransport } from '../net/host-transport';
import { randomCode } from '../net/config';
import { ClientMessage, HostMessage, isClientMessage } from '../core/protocol';
import {
  Outgoing, RoomState, createRoom, handleDisconnect, handleGameMessage, handleJoin, hostEndGame, removePlayer,
  restoreRoom, serializeRoom, setConfig, setHostPlays, startGame,
} from '../core/room';
import { GameRuleError, MIN_PLAYERS, MIN_PLAYERS_FOR_ACCOMPLICE, publicView, viewFor } from '../core/game';
import { deckFromNames } from '../core/deck';
import { cryptoRng } from '../core/rng';
import { GameConfig, PlayerId } from '../core/types';
import baralho from '../core/cartas.json';
import { KEYS } from './storage';

export const DECK = deckFromNames(baralho);

/** Cartas de cada tipo por jogador que o anfitrião pode escolher, e o padrão das salas novas. */
export const CARDS_PER_TYPE = [3, 4, 5] as const;
const DEFAULT_CARDS = 5;

/** Sem notícia de um jogador por este tempo, a conexão é considerada morta. */
const PEER_TIMEOUT_MS = 20_000;

/**
 * A sala no celular do anfitrião: liga o núcleo (room.ts) ao PeerJS e ao localStorage.
 * O anfitrião não passa pela rede: as ações dele chamam o núcleo direto.
 */
@Injectable({ providedIn: 'root' })
export class HostRoomService {
  readonly room = signal<RoomState | null>(null);
  readonly status = signal<HostStatus>('starting');
  /** Último erro de regra para mostrar ao anfitrião. */
  readonly error = signal<string | null>(null);

  readonly code = computed(() => this.room()?.roomCode ?? '');
  readonly game = computed(() => this.room()?.game ?? null);
  readonly running = computed(() => {
    const g = this.game();
    return !!g && g.phase !== 'ended';
  });
  /** Jogadores conectados agora, que entram no próximo sorteio. */
  readonly readyPlayers = computed(() => {
    const r = this.room();
    return r ? r.lobby.filter((p) => r.connected.includes(p.id)) : [];
  });
  readonly canStart = computed(() => this.readyPlayers().length >= MIN_PLAYERS && !this.running());
  readonly canUseAccomplice = computed(() => this.readyPlayers().length >= MIN_PLAYERS_FOR_ACCOMPLICE);
  /** Visão do próprio anfitrião quando ele joga. */
  readonly myView = computed(() => {
    const r = this.room();
    return r?.game && r.game.roles[r.hostId] ? viewFor(r.game, r.hostId) : null;
  });
  /** Visão de mesa, sem segredos (modo observador). */
  readonly tableView = computed(() => {
    const g = this.game();
    return g ? publicView(g) : null;
  });

  private transport?: HostTransport<unknown, HostMessage>;
  private connToPlayer = new Map<string, PlayerId>();
  private playerToConn = new Map<PlayerId, string>();
  private lastSeen = new Map<string, number>();
  private watchdog?: ReturnType<typeof setInterval>;

  static hasSaved(): string | null {
    return restoreRoom(localStorage.getItem(KEYS.hostRoom))?.roomCode ?? null;
  }

  create(hostName: string, hostPlays: boolean): void {
    this.stop();
    const host = { id: crypto.randomUUID(), name: hostName.trim() || 'Anfitrião' };
    const room = createRoom(randomCode(), host, crypto.randomUUID(), hostPlays);
    this.commit({ ...room, config: { ...room.config, withCards: true, cardsPerType: DEFAULT_CARDS } });
    this.listen(false);
  }

  /** Reabre a sala salva neste aparelho. Retorna false se não há sala (ou expirou). */
  resume(): boolean {
    if (this.room() && this.transport) return true;
    const saved = restoreRoom(localStorage.getItem(KEYS.hostRoom));
    if (!saved) return false;
    this.room.set(saved);
    this.listen(true);
    return true;
  }

  /** Fecha a sala de vez e apaga do aparelho. */
  close(): void {
    this.stop();
    this.room.set(null);
    localStorage.removeItem(KEYS.hostRoom);
  }

  // ---------- Ações do anfitrião ----------

  setOptions(useAccomplice: boolean, useWitness: boolean): void {
    this.apply((r) => setConfig(r, { ...r.config, useAccomplice, useWitness: useAccomplice && useWitness }));
  }

  /** Cartas no app (n de cada tipo por jogador) ou null = cartas físicas, o app só sorteia papéis. */
  setCards(n: number | null): void {
    this.apply((r) =>
      setConfig(r, { ...r.config, withCards: n !== null, cardsPerType: n ?? r.config.cardsPerType }),
    );
  }

  setRotateForensic(on: boolean): void {
    this.apply((r) => setConfig(r, { ...r.config, rotateForensic: on }));
  }

  setHostPlays(plays: boolean): void {
    this.apply((r) => setHostPlays(r, plays));
  }

  remove(id: PlayerId): void {
    const conn = this.playerToConn.get(id);
    this.apply((r) => removePlayer(r, id));
    if (conn) {
      setTimeout(() => this.transport?.kick(conn), 300); // dá tempo de o "kicked" chegar
      this.forget(conn);
    }
  }

  start(): void {
    this.apply((r) => {
      // Abaixo de 6 o Cúmplice e a Testemunha saem sozinhos, em vez de travar o sorteio.
      const n = r.lobby.filter((p) => r.connected.includes(p.id)).length;
      const cfg: GameConfig =
        n < MIN_PLAYERS_FOR_ACCOMPLICE ? { ...r.config, useAccomplice: false, useWitness: false } : r.config;
      return startGame({ ...r, config: cfg }, DECK, cryptoRng());
    });
  }

  endTimeUp(): void {
    this.apply((r) => hostEndGame(r));
  }

  /** Jogadas do anfitrião quando ele também joga (mesmas regras de qualquer jogador). */
  play(msg: ClientMessage): void {
    const r = this.room();
    if (!r) return;
    this.apply((room) => handleGameMessage(room, room.hostId, msg));
  }

  // ---------- Rede ----------

  private listen(resuming: boolean, attempt = 0): void {
    const code = this.code();
    const t = new HostTransport<unknown, HostMessage>(code, {
      onStatus: (s, detail) => {
        if (s === 'error' && detail === 'unavailable-id') {
          t.destroy();
          if (resuming && attempt < 8) {
            // Logo depois de recarregar, o servidor ainda segura o id antigo por alguns segundos.
            this.status.set('reconnecting');
            setTimeout(() => this.transport === t && this.listen(true, attempt + 1), 2500);
          } else if (!resuming) {
            const r = this.room()!;
            this.commit({ ...r, roomCode: randomCode() });
            this.listen(false);
          } else {
            this.status.set('error');
          }
          return;
        }
        this.status.set(s);
      },
      onOpen: (conn) => this.lastSeen.set(conn, Date.now()),
      onMessage: (conn, data) => this.receive(conn, data),
      onClose: (conn) => this.dropConn(conn),
    });
    this.transport = t;
    void t.start();
    clearInterval(this.watchdog);
    this.watchdog = setInterval(() => this.checkAlive(), 5000);
  }

  private receive(conn: string, data: unknown): void {
    this.lastSeen.set(conn, Date.now());
    if (!isClientMessage(data)) return;
    const room = this.room();
    if (!room) return;

    if (data.type === 'join') {
      const r = handleJoin(room, data, crypto.randomUUID(), crypto.randomUUID());
      // Se o jogador voltou por outra conexão, a antiga deixa de valer.
      const previous = this.playerToConn.get(r.playerId);
      if (previous && previous !== conn) this.forget(previous);
      this.bind(conn, r.playerId);
      this.commit(r.room);
      this.dispatch(r.out);
      if (r.out.some((o) => o.msg.type === 'rejected' && o.msg.reason === 'name-taken')) this.forget(conn);
      return;
    }

    const from = this.connToPlayer.get(conn);
    if (!from) return;
    const r = handleGameMessage(room, from, data);
    if (r.room !== room) this.commit(r.room);
    this.dispatch(r.out);
  }

  private dropConn(conn: string): void {
    const id = this.connToPlayer.get(conn);
    this.forget(conn);
    const room = this.room();
    if (!id || !room || !room.connected.includes(id)) return;
    const r = handleDisconnect(room, id);
    this.commit(r.room);
    this.dispatch(r.out);
  }

  private checkAlive(): void {
    const now = Date.now();
    for (const [conn, seen] of this.lastSeen) {
      if (now - seen > PEER_TIMEOUT_MS) {
        this.transport?.kick(conn);
        this.dropConn(conn);
        this.lastSeen.delete(conn);
      }
    }
  }

  private bind(conn: string, id: PlayerId): void {
    this.connToPlayer.set(conn, id);
    this.playerToConn.set(id, conn);
  }

  private forget(conn: string): void {
    const id = this.connToPlayer.get(conn);
    this.connToPlayer.delete(conn);
    if (id && this.playerToConn.get(id) === conn) this.playerToConn.delete(id);
  }

  /** Envia cada mensagem. As do próprio anfitrião não passam pela rede: a tela dele lê o estado direto. */
  private dispatch(out: Outgoing[]): void {
    const hostId = this.room()?.hostId;
    for (const o of out) {
      if (o.to === 'all') {
        for (const conn of this.playerToConn.values()) this.transport?.send(conn, o.msg);
      } else if (o.to === hostId) {
        if (o.msg.type === 'error') this.error.set(o.msg.message);
      } else {
        const conn = this.playerToConn.get(o.to);
        if (conn) this.transport?.send(conn, o.msg);
      }
    }
  }

  private apply(fn: (r: RoomState) => { room: RoomState; out: Outgoing[] }): void {
    const room = this.room();
    if (!room) return;
    try {
      const r = fn(room);
      this.error.set(null);
      this.commit(r.room);
      this.dispatch(r.out);
    } catch (e) {
      if (e instanceof GameRuleError) this.error.set(e.message);
      else throw e;
    }
  }

  private commit(room: RoomState): void {
    this.room.set(room);
    localStorage.setItem(KEYS.hostRoom, serializeRoom(room));
  }

  private stop(): void {
    clearInterval(this.watchdog);
    this.transport?.destroy();
    this.transport = undefined;
    this.connToPlayer.clear();
    this.playerToConn.clear();
    this.lastSeen.clear();
  }
}
