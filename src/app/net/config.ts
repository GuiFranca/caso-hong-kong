import type { PeerOptions } from 'peerjs';

/** Prefixo dos ids de peer, para não colidir com outros apps no servidor público. */
export const PEER_PREFIX = 'dmhk-sorteio-';

/**
 * Sinalização: por padrão o servidor público do PeerJS (0.peerjs.com).
 * Para testes locais, `?signal=localhost:9000` aponta para um `peerjs --port 9000`.
 */
export function peerOptions(): PeerOptions {
  const opts: PeerOptions = {
    debug: 1,
    config: {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:global.stun.twilio.com:3478' },
      ],
    },
  };
  const signal = new URLSearchParams(location.search).get('signal') ?? sessionStorage.getItem('signal');
  if (signal) {
    sessionStorage.setItem('signal', signal);
    const [host, port] = signal.split(':');
    Object.assign(opts, { host, port: Number(port ?? 9000), path: '/', secure: false });
  }
  return opts;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function randomCode(len = 5): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
