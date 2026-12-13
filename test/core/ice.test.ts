import { describe, expect, it } from 'vitest';
import { ICE_SERVERS, hasTurn } from '../../src/app/net/ice';

describe('servidores ICE', () => {
  it('incluem TURN (sem ele, quem está no 4G não conecta ao anfitrião no Wi-Fi)', () => {
    expect(hasTurn(ICE_SERVERS)).toBe(true);
  });
  it('incluem STUN', () => {
    expect(ICE_SERVERS.some((s) => [s.urls].flat().some((u) => u.startsWith('stun:')))).toBe(true);
  });
});

describe('TURN extra (opcional)', () => {
  it('sem URL configurada, usa só os servidores fixos', async () => {
    expect(await (await import('../../src/app/net/ice')).loadIceServers('')).toBe(ICE_SERVERS);
  });
});
