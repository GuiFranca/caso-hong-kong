/**
 * Servidores ICE do WebRTC.
 * STUN descobre o endereço público; TURN retransmite quando a conexão direta não fecha
 * (típico no 4G/5G, com NAT de operadora). Sem TURN, quem está fora do Wi-Fi do anfitrião
 * fica preso em "Conectando…".
 * Os TURN abaixo são os gratuitos do próprio PeerJS (os mesmos do padrão da biblioteca).
 */
export const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
  {
    urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'],
    username: 'peerjs',
    credential: 'peerjsp',
  },
];

export function hasTurn(servers: RTCIceServer[]): boolean {
  return servers.some((s) => [s.urls].flat().some((u) => /^turns?:/.test(u)));
}

/**
 * TURN extra, opcional (ex.: Metered, plano gratuito, com TURN em TCP/443 que passa por quase toda rede).
 * Cole aqui a URL de credenciais do painel, no formato:
 *   https://SEU-APP.metered.live/api/v1/turn/credentials?apiKey=SUA_CHAVE
 * A chave é feita para ficar no navegador (dá para restringir o domínio no painel do Metered).
 * Vazio = usa só os servidores acima.
 */
export const TURN_CREDENTIALS_URL = '';

let cached: Promise<RTCIceServer[]> | null = null;

/** Lista final de servidores ICE: o TURN extra (se houver e responder em 4 s) + os fixos. */
export function loadIceServers(url = TURN_CREDENTIALS_URL): Promise<RTCIceServer[]> {
  if (!url) return Promise.resolve(ICE_SERVERS);
  cached ??= fetch(url, { signal: AbortSignal.timeout(4000) })
    .then((r) => (r.ok ? r.json() : []))
    .then((extra: unknown) => (Array.isArray(extra) ? [...(extra as RTCIceServer[]), ...ICE_SERVERS] : ICE_SERVERS))
    .catch(() => ICE_SERVERS);
  return cached;
}
