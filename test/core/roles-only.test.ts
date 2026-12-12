import { describe, expect, it } from 'vitest';
import { accuse, chooseSolution, drawGame, endWithoutSolve, playerWithRole, publicView, viewFor } from '../../src/app/core/game';
import { createRoom, handleGameMessage, handleJoin, startGame } from '../../src/app/core/room';
import { deckFromNames } from '../../src/app/core/deck';
import { seededRng } from '../../src/app/core/rng';
import { GameConfig, LobbyPlayer } from '../../src/app/core/types';

const tinyDeck = deckFromNames({ means: ['Faca'], clues: ['Chave'] });
const players = (n: number): LobbyPlayer[] => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `J${String(i + 1).padStart(2, '0')}` }));
const cfg = (n: number): GameConfig => ({ withCards: false, useAccomplice: n >= 6, useWitness: n >= 6 });

describe('só papéis (cartas na mesa física)', () => {
  it.each([4, 5, 6, 12, 13, 30])('sorteia só papéis para %i jogadores, sem depender do baralho', n => {
    const g = drawGame(players(n), cfg(n), tinyDeck, seededRng(n));
    const roles = Object.values(g.roles);
    expect(roles).toHaveLength(n);
    expect(roles.filter(r => r === 'forensic')).toHaveLength(1);
    expect(roles.filter(r => r === 'murderer')).toHaveLength(1);
    expect(roles.filter(r => r === 'accomplice')).toHaveLength(n >= 6 ? 1 : 0);
    expect(roles.filter(r => r === 'witness')).toHaveLength(n >= 6 ? 1 : 0);
    expect(g.hands).toEqual({});
    expect(g.phase).toBe('investigation');
  });

  it('o papel de Perito também é sorteado (varia com o sorteio)', () => {
    const forensics = new Set(Array.from({ length: 30 }, (_, s) => playerWithRole(drawGame(players(8), cfg(8), tinyDeck, seededRng(s)), 'forensic')));
    expect(forensics.size).toBeGreaterThan(3);
  });

  it('visões: Cúmplice vê o Assassino, Testemunha vê os dois, Perito vê todos, investigador nada', () => {
    const g = drawGame(players(8), cfg(8), tinyDeck, seededRng(42));
    const m = playerWithRole(g, 'murderer')!, a = playerWithRole(g, 'accomplice')!;
    const w = playerWithRole(g, 'witness')!, f = playerWithRole(g, 'forensic')!;
    const inv = Object.keys(g.roles).find(id => g.roles[id] === 'investigator')!;
    expect(viewFor(g, a).partnerIds).toEqual([m]);
    expect(viewFor(g, m).partnerIds).toEqual([a]);
    expect(new Set(viewFor(g, w).suspectIds)).toEqual(new Set([m, a]));
    expect(viewFor(g, f).allRoles).toEqual(g.roles);
    const vi = viewFor(g, inv);
    expect(vi.allRoles).toBeUndefined();
    expect(vi.partnerIds).toBeUndefined();
    expect(vi.suspectIds).toBeUndefined();
    expect(vi.canAccuse).toBe(false);
    expect(vi.table.every(s => s.hand === null)).toBe(true);
    // O Perito é público na mesa; os outros papéis não.
    expect(vi.table.filter(s => s.isForensic).map(s => s.id)).toEqual([f]);
  });

  it('escolha do crime e acusação no app são recusadas', () => {
    const g = drawGame(players(6), cfg(6), tinyDeck, seededRng(1));
    const m = playerWithRole(g, 'murderer')!;
    expect(() => chooseSolution(g, m, { meansId: 'M-001', clueId: 'P-001' })).toThrow(/mesa física/);
    expect(() => accuse(g, m, 'p1', { meansId: 'M-001', clueId: 'P-001' })).toThrow(/mesa física/);
  });

  it('encerrar a rodada revela os papéis sem declarar vencedor', () => {
    const g = endWithoutSolve(drawGame(players(5), cfg(5), tinyDeck, seededRng(2)));
    expect(g.phase).toBe('ended');
    expect(g.winner).toBeNull();
    expect(g.endReason).toBe('round-over');
    expect(publicView(g).allRoles).toEqual(g.roles);
  });

  it('pela sala: o Perito encerra a rodada com end-time-up', () => {
    let room = createRoom('ABCDE', { id: 'h', name: 'Host' }, 'th');
    for (let i = 1; i <= 4; i++) room = handleJoin(room, { v: 1, type: 'join', name: `J${i}` }, `p${i}`, `t${i}`).room;
    room = startGame({ ...room, config: { ...room.config, withCards: false } }, tinyDeck, seededRng(3)).room;
    const f = playerWithRole(room.game!, 'forensic')!;
    const r = handleGameMessage(room, f, { v: 1, type: 'end-time-up' });
    expect(r.room.game!.endReason).toBe('round-over');
    expect(r.out.every(o => o.msg.type === 'view')).toBe(true);
  });
});
