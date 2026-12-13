import Peer, { DataConnection } from 'peerjs';
import { PEER_PREFIX, peerOptions } from './config';
import { loadIceServers } from './ice';

export type HostStatus = 'starting' | 'online' | 'reconnecting' | 'error';

export interface HostTransportEvents<In> {
  onStatus(status: HostStatus, detail?: string): void;
  /** Conexão aberta. `connId` identifica esta conexão (o id de peer do aparelho nesta aba). */
  onOpen(connId: string): void;
  onMessage(connId: string, msg: In): void;
  onClose(connId: string): void;
}

/**
 * O celular do anfitrião vira o "servidor": registra o id `PEER_PREFIX + código`
 * no servidor de sinalização e aceita DataConnections dos jogadores.
 * Quem é quem (jogador, token) fica com a camada de cima; aqui é só conexão.
 */
export class HostTransport<In, Out> {
  private peer?: Peer;
  private conns = new Map<string, DataConnection>();
  private destroyed = false;

  constructor(
    readonly code: string,
    private ev: HostTransportEvents<In>,
  ) {}

  async start(): Promise<void> {
    this.ev.onStatus('starting');
    const ice = await loadIceServers();
    if (this.destroyed) return;
    const peer = new Peer(PEER_PREFIX + this.code, peerOptions(ice));
    this.peer = peer;
    peer.on('open', () => this.ev.onStatus('online'));
    peer.on('connection', (conn) => this.accept(conn));
    peer.on('disconnected', () => {
      if (this.destroyed) return;
      // Perdeu só a sinalização: as conexões de dados seguem vivas. Tenta voltar.
      this.ev.onStatus('reconnecting');
      setTimeout(() => !this.destroyed && !peer.destroyed && peer.reconnect(), 1500);
    });
    peer.on('error', (err) => {
      const type = (err as { type?: string }).type;
      if (type === 'unavailable-id') {
        this.ev.onStatus('error', 'unavailable-id');
      } else if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
        this.ev.onStatus('reconnecting', type);
        setTimeout(() => !this.destroyed && !peer.destroyed && peer.disconnected && peer.reconnect(), 3000);
      } else if (type !== 'peer-unavailable') {
        this.ev.onStatus('error', type ?? String(err));
      }
    });
  }

  private accept(conn: DataConnection): void {
    const clientId = conn.peer;
    conn.on('open', () => {
      const old = this.conns.get(clientId);
      if (old && old !== conn) old.close();
      this.conns.set(clientId, conn);
      this.ev.onOpen(clientId);
    });
    conn.on('data', (data) => {
      if (this.conns.get(clientId) !== conn) return;
      this.ev.onMessage(clientId, data as In);
    });
    const closed = () => {
      if (this.conns.get(clientId) === conn) {
        this.conns.delete(clientId);
        this.ev.onClose(clientId);
      }
    };
    conn.on('close', closed);
    conn.on('error', closed);
  }

  send(clientId: string, msg: Out): boolean {
    const conn = this.conns.get(clientId);
    if (!conn?.open) return false;
    conn.send(msg);
    return true;
  }

  broadcast(msg: Out | ((clientId: string) => Out | null)): void {
    for (const [id, conn] of this.conns) {
      if (!conn.open) continue;
      const m = typeof msg === 'function' ? (msg as (c: string) => Out | null)(id) : msg;
      if (m !== null) conn.send(m);
    }
  }

  isConnected(clientId: string): boolean {
    return !!this.conns.get(clientId)?.open;
  }

  kick(clientId: string): void {
    this.conns.get(clientId)?.close();
    this.conns.delete(clientId);
  }

  destroy(): void {
    this.destroyed = true;
    this.peer?.destroy();
    this.conns.clear();
  }
}
