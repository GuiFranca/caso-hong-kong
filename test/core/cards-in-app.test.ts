import { describe, expect, it } from 'vitest';
import { chooseSolution, drawGame, endWithoutSolve, maxPlayersForDeck, playerWithRole, publicView, viewFor } from '../../src/app/core/game';
import { deckFromNames } from '../../src/app/core/deck';
import { seededRng } from '../../src/app/core/rng';
import baralho from '../../src/app/core/cartas.json';

const deck = deckFromNames(baralho);
const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `J${i}` }));
const cfg = { withCards: true, cardsPerType: 5, useAccomplice: true, useWitness: true };

describe('cartas no app, 5 de cada tipo', () => {
  it('cada um recebe 5 + 5 sem repetição; o Perito não recebe', () => {
    const g = drawGame(players(12), cfg, deck, seededRng(1));
    const hands = Object.values(g.hands);
    expect(hands).toHaveLength(11);
    expect(hands.every(h => h.means.length === 5 && h.clues.length === 5)).toBe(true);
    const ids = hands.flatMap(h => [...h.means, ...h.clues].map(c => c.id));
    expect(new Set(ids).size).toBe(110);
  });
  it('comporta até 19 jogadores', () => {
    expect(maxPlayersForDeck(deck, 5)).toBe(19);
    expect(() => drawGame(players(20), cfg, deck, seededRng(1))).toThrow(/19 jogadores/);
  });
  it('o crime só chega a Assassino, Cúmplice e Perito', () => {
    let g = drawGame(players(8), cfg, deck, seededRng(2));
    const m = playerWithRole(g, 'murderer')!;
    g = chooseSolution(g, m, { meansId: g.hands[m].means[4].id, clueId: g.hands[m].clues[4].id });
    for (const [id, role] of Object.entries(g.roles)) {
      expect(!!viewFor(g, id).solution).toBe(['murderer', 'accomplice', 'forensic'].includes(role));
    }
    expect(publicView(g).solution).toBeUndefined();
  });
  it('encerrar antes da escolha do crime não dá vitória a ninguém', () => {
    const g = endWithoutSolve(drawGame(players(6), cfg, deck, seededRng(3)));
    expect([g.winner, g.endReason]).toEqual([null, 'cancelled']);
  });
});
