import { describe, expect, it } from 'vitest';
import { accuse, chooseSolution, drawGame, guessWitness, maxPlayersForDeck, playerWithRole, viewFor } from '../../src/app/core/game';
import { deckFromNames } from '../../src/app/core/deck';
import { seededRng } from '../../src/app/core/rng';
import { GameConfig, LobbyPlayer } from '../../src/app/core/types';

const bigDeck = deckFromNames({
  means: Array.from({ length: 90 }, (_, i) => `Meio ${i + 1}`),
  clues: Array.from({ length: 200 }, (_, i) => `Pista ${i + 1}`),
});
const players = (n: number): LobbyPlayer[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `Jogador ${String(i + 1).padStart(2, '0')}` }));
const full: GameConfig = { useAccomplice: true, useWitness: true };

describe('drawGame', () => {
  it('o baralho base (90 Meios, 200 Pistas) comporta 22 jogadores com cartas mais o Perito', () => {
    expect(maxPlayersForDeck(bigDeck)).toBe(23);
  });

  it.each([4, 5, 6, 12, 16, 23])('distribui papéis corretos para %i jogadores', n => {
    const cfg: GameConfig = n >= 6 ? full : { useAccomplice: false, useWitness: false };
    const g = drawGame(players(n), cfg, bigDeck, seededRng(n));
    const roles = Object.values(g.roles);
    expect(roles.filter(r => r === 'forensic')).toHaveLength(1);
    expect(roles.filter(r => r === 'murderer')).toHaveLength(1);
    expect(roles.filter(r => r === 'accomplice')).toHaveLength(n >= 6 ? 1 : 0);
    expect(roles.filter(r => r === 'witness')).toHaveLength(n >= 6 ? 1 : 0);
    expect(roles.filter(r => r === 'investigator')).toHaveLength(n - (n >= 6 ? 4 : 2));
  });

  it('dá 4+4 cartas sem repetir a quem não é Perito, e nada ao Perito', () => {
    const g = drawGame(players(12), full, bigDeck, seededRng(1));
    const fs = playerWithRole(g, 'forensic')!;
    expect(g.hands[fs]).toBeUndefined();
    const all = Object.values(g.hands).flatMap(h => [...h.means, ...h.clues].map(c => c.id));
    expect(all).toHaveLength(11 * 8);
    expect(new Set(all).size).toBe(all.length);
    for (const h of Object.values(g.hands)) {
      expect(h.means).toHaveLength(4);
      expect(h.clues).toHaveLength(4);
    }
  });

  it('respeita o Perito escolhido', () => {
    const g = drawGame(players(8), { ...full, forensicId: 'p3' }, bigDeck, seededRng(7));
    expect(g.roles.p3).toBe('forensic');
  });

  it('é repetível com a mesma semente e muda com outra', () => {
    const a = drawGame(players(10), full, bigDeck, seededRng(42));
    const b = drawGame(players(10), full, bigDeck, seededRng(42));
    const c = drawGame(players(10), full, bigDeck, seededRng(43));
    expect(a).toEqual(b);
    expect(a.roles).not.toEqual(c.roles);
  });

  it('o Assassino cai em lugares diferentes ao longo de muitos sorteios', () => {
    const seen = new Set<string>();
    for (let s = 0; s < 200; s++) seen.add(playerWithRole(drawGame(players(6), full, bigDeck, seededRng(s)), 'murderer')!);
    expect(seen.size).toBe(6);
  });

  it('recusa configurações fora da regra', () => {
    expect(() => drawGame(players(3), { useAccomplice: false, useWitness: false }, bigDeck, seededRng(1)))
      .toThrow(expect.objectContaining({ code: 'too-few-players' }));
    expect(() => drawGame(players(5), { useAccomplice: true, useWitness: false }, bigDeck, seededRng(1)))
      .toThrow(expect.objectContaining({ code: 'accomplice-needs-6' }));
    expect(() => drawGame(players(8), { useAccomplice: false, useWitness: true }, bigDeck, seededRng(1)))
      .toThrow(expect.objectContaining({ code: 'witness-needs-accomplice' }));
    expect(() => drawGame(players(24), full, bigDeck, seededRng(1)))
      .toThrow(expect.objectContaining({ code: 'deck-too-small' }));
  });
});

describe('viewFor', () => {
  const g = drawGame(players(10), full, bigDeck, seededRng(5));
  const id = (r: Parameters<typeof playerWithRole>[1]) => playerWithRole(g, r)!;
  const investigator = id('investigator');

  it('o Investigador não recebe papel de ninguém além do próprio', () => {
    const v = viewFor(g, investigator);
    expect(v.allRoles).toBeUndefined();
    expect(v.partnerIds).toBeUndefined();
    expect(v.suspectIds).toBeUndefined();
    expect(v.solution).toBeUndefined();
    expect(JSON.stringify(v)).not.toMatch(/murderer|accomplice|witness/);
  });

  it('as mãos são públicas para todos, como na mesa', () => {
    const v = viewFor(g, investigator);
    expect(v.table.filter(s => s.hand)).toHaveLength(9);
  });

  it('Assassino e Cúmplice veem um ao outro', () => {
    expect(viewFor(g, id('murderer')).partnerIds).toEqual([id('accomplice')]);
    expect(viewFor(g, id('accomplice')).partnerIds).toEqual([id('murderer')]);
  });

  it('a Testemunha vê os dois sem saber quem é quem (ordem por nome)', () => {
    const v = viewFor(g, id('witness'));
    expect(new Set(v.suspectIds)).toEqual(new Set([id('murderer'), id('accomplice')]));
    const names = v.suspectIds!.map(s => g.players.find(p => p.id === s)!.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'pt-BR')));
  });

  it('o Perito vê todos os papéis', () => {
    expect(viewFor(g, id('forensic')).allRoles).toEqual(g.roles);
  });
});

describe('fluxo da partida', () => {
  const base = drawGame(players(8), full, bigDeck, seededRng(9));
  const m = playerWithRole(base, 'murderer')!;
  const w = playerWithRole(base, 'witness')!;
  const inv = playerWithRole(base, 'investigator')!;
  const fs = playerWithRole(base, 'forensic')!;
  const sol = { meansId: base.hands[m].means[0].id, clueId: base.hands[m].clues[0].id };

  it('só o Assassino escolhe, e só da própria mão', () => {
    expect(() => chooseSolution(base, inv, sol)).toThrow(expect.objectContaining({ code: 'not-murderer' }));
    const other = base.hands[inv];
    expect(() => chooseSolution(base, m, { meansId: other.means[0].id, clueId: sol.clueId }))
      .toThrow(expect.objectContaining({ code: 'card-not-in-hand' }));
    expect(chooseSolution(base, m, sol).phase).toBe('investigation');
  });

  it('acusação errada gasta o crachá; não dá para acusar duas vezes', () => {
    const g = chooseSolution(base, m, sol);
    const wrong = { meansId: base.hands[m].means[1].id, clueId: sol.clueId };
    const r = accuse(g, inv, m, wrong);
    expect(r.correct).toBe(false);
    expect(viewFor(r.state, inv).canAccuse).toBe(false);
    expect(() => accuse(r.state, inv, m, sol)).toThrow(expect.objectContaining({ code: 'badge-used' }));
    expect(() => accuse(g, fs, m, sol)).toThrow(expect.objectContaining({ code: 'forensic-cannot-accuse' }));
  });

  it('acerto com Testemunha abre a chance do Assassino achar a Testemunha', () => {
    const g = chooseSolution(base, m, sol);
    const r = accuse(g, inv, m, sol);
    expect(r.correct).toBe(true);
    expect(r.state.phase).toBe('witness-guess');
    expect(guessWitness(r.state, m, w).winner).toBe('murderer');
    expect(guessWitness(r.state, m, inv === w ? fs : inv).winner).toBe('investigators');
  });

  it('acerto sem Testemunha encerra com vitória dos Investigadores', () => {
    const g0 = drawGame(players(5), { useAccomplice: false, useWitness: false }, bigDeck, seededRng(3));
    const mm = playerWithRole(g0, 'murderer')!;
    const ii = playerWithRole(g0, 'investigator')!;
    const s = { meansId: g0.hands[mm].means[2].id, clueId: g0.hands[mm].clues[3].id };
    const r = accuse(chooseSolution(g0, mm, s), ii, mm, s);
    expect(r.state.winner).toBe('investigators');
    expect(viewFor(r.state, ii).allRoles).toEqual(g0.roles);
  });
});
