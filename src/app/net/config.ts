import type { PeerOptions } from 'peerjs';
import { ICE_SERVERS } from './ice';

/** Prefixo dos ids de peer, para não colidir com outros apps no servidor público. */
export const PEER_PREFIX = 'dmhk-sorteio-';

/**
 * Sinalização: por padrão o servidor público do PeerJS (0.peerjs.com).
 * Para testes locais, `?signal=localhost:9000` aponta para um `peerjs --port 9000`.
 */
export function peerOptions(iceServers: RTCIceServer[] = ICE_SERVERS): PeerOptions {
  const opts: PeerOptions = {
    debug: 1,
    config: {
      iceServers,
      // Diagnóstico: ?relay=1 obriga tudo a passar pelo TURN (prova que o TURN funciona sem sair do Wi-Fi).
      iceTransportPolicy: flag('relay') === '1' ? 'relay' : 'all',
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

/** Lê um parâmetro da URL e o guarda na aba, para valer também nas páginas seguintes. */
function flag(name: string): string | null {
  const v = new URLSearchParams(location.search).get(name);
  if (v !== null) sessionStorage.setItem(name, v);
  return v ?? sessionStorage.getItem(name);
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function randomCode(len = 5): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
