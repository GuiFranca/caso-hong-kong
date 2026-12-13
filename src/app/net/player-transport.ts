import Peer, { DataConnection } from 'peerjs';
import { PEER_PREFIX, peerOptions } from './config';
import { loadIceServers } from './ice';

export type PlayerStatus = 'connecting' | 'connected' | 'retrying' | 'not-found';

export interface PlayerTransportEvents<In> {
  onStatus(status: PlayerStatus, detail?: string): void;
  onMessage(msg: In): void;
}

/**
 * Jogador: abre uma DataConnection até o anfitrião e reconecta sozinho
 * (backoff até 5 s) se a conexão cair ou o anfitrião recarregar a página.
 */
export class PlayerTransport<In, Out> {
  private peer?: Peer;
  private conn?: DataConnection;
  private destroyed = false;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private attempts = 0;
  /** Mensagem enviada a cada (re)conexão — ex.: hello com nome e código. */
  helloFactory?: () => Out;

  constructor(
    readonly code: string,
    private ev: PlayerTransportEvents<In>,
  ) {}

  async start(): Promise<void> {
    this.ev.onStatus('connecting');
    const ice = await loadIceServers();
    if (this.destroyed) return;
    const peer = new Peer(peerOptions(ice));
    this.peer = peer;
    peer.on('open', () => this.dial());
    peer.on('disconnected', () => {
      if (!this.destroyed && !peer.destroyed) setTimeout(() => peer.reconnect(), 1500);
    });
    peer.on('error', (err) => {
      const type = (err as { type?: string }).type;
      if (type === 'peer-unavailable') {
        this.ev.onStatus(this.attempts > 3 ? 'not-found' : 'retrying', type);
        this.scheduleRetry();
      } else if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
        this.ev.onStatus('retrying', type);
        this.scheduleRetry();
      }
    });
    document.addEventListener('visibilitychange', this.onVisible);
  }

  private onVisible = () => {
    // Celular voltou do bloqueio: se a conexão caiu, tenta já.
    if (document.visibilityState === 'visible' && !this.conn?.open) {
      clearTimeout(this.retryTimer);
      this.retryTimer = undefined;
      this.reconnectNow();
    }
  };

  private reconnectNow(): void {
    if (this.destroyed || !this.peer) return;
    if (this.peer.disconnected && !this.peer.destroyed) this.peer.reconnect();
    else this.dial();
  }

  private dial(): void {
    if (this.destroyed || !this.peer || this.peer.disconnected) return;
    this.attempts++;
    this.conn?.close();
    const conn = this.peer.connect(PEER_PREFIX + this.code, {
      reliable: true,
      serialization: 'json',
    });
    this.conn = conn;
    const timeout = setTimeout(() => {
      if (!conn.open && this.conn === conn) {
        conn.close();
        this.scheduleRetry();
      }
    }, 8000);
    conn.on('open', () => {
      clearTimeout(timeout);
      this.attempts = 0;
      this.ev.onStatus('connected');
      if (this.helloFactory) conn.send(this.helloFactory());
    });
    conn.on('data', (d) => this.conn === conn && this.ev.onMessage(d as In));
    const lost = () => {
      clearTimeout(timeout);
      if (this.conn !== conn || this.destroyed) return;
      this.ev.onStatus('retrying');
      this.scheduleRetry();
    };
    conn.on('close', lost);
    conn.on('error', lost);
  }

  private scheduleRetry(): void {
    if (this.destroyed || this.retryTimer) return;
    const delay = Math.min(5000, 800 * Math.max(1, this.attempts));
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      this.reconnectNow();
    }, delay);
  }

  /** Derruba a conexão atual e disca de novo (usado quando o anfitrião para de responder). */
  forceReconnect(): void {
    if (this.destroyed) return;
    const old = this.conn;
    this.conn = undefined;
    old?.close();
    this.ev.onStatus('retrying');
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    this.reconnectNow();
  }

  get connected(): boolean {
    return !!this.conn?.open;
  }

  send(msg: Out): boolean {
    if (!this.conn?.open) return false;
    this.conn.send(msg);
    return true;
  }

  destroy(): void {
    this.destroyed = true;
    clearTimeout(this.retryTimer);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.conn?.close();
    this.peer?.destroy();
  }
}
