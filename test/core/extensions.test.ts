import { describe, expect, it } from 'vitest';
import {
  createRoom, handleGameMessage, handleJoin, hostEndGame, removePlayer, restoreRoom, serializeRoom, setHostPlays, startGame,
} from '../../src/app/core/room';
import { accuse, chooseSolution, drawGame, playerWithRole, publicView, viewFor } from '../../src/app/core/game';
import { deckFromNames } from '../../src/app/core/deck';
import { seededRng } from '../../src/app/core/rng';
import { isClientMessage } from '../../src/app/core/protocol';
import { GameState, LobbyPlayer } from '../../src/app/core/types';
import baralho from '../../src/app/core/cartas.json';

const deck = deckFromNames(baralho);
const host: LobbyPlayer = { id: 'h', name: 'Anfitrião' };

function roomWith(n: number, hostPlays = true) {
  let room = createRoom('ABCDE', host, 'tok-h', hostPlays);
  for (let i = 1; i <= n; i++) {
    room = handleJoin(room, { v: 1, type: 'join', name: `J${i}` }, `p${i}`, `tok-${i}`).room;
  }
  return room;
}

function solved(g: GameState): GameState {
  const m = playerWithRole(g, 'murderer')!;
  return chooseSolution(g, m, { meansId: g.hands[m].means[0].id, clueId: g.hands[m].clues[0].id });
}

describe('baralho do app (cartas.json)', () => {
  it('comporta pelo menos 22 jogadores com cartas mais o Perito, sem nomes repetidos', () => {
    expect(deck.means.length).toBeGreaterThanOrEqual(84);
    expect(deck.clues.length).toBeGreaterThanOrEqual(84);
    const lower = (xs: { name: string }[]) => xs.map(c => c.name.toLocaleLowerCase('pt-BR'));
    expect(new Set(lower(deck.means)).size).toBe(deck.means.length);
    expect(new Set(lower(deck.clues)).size).toBe(deck.clues.length);
  });
});

describe('anfitrião observador (hub)', () => {
  it('não entra no lobby nem no sorteio', () => {
    let room = roomWith(4, false);
    expect(room.lobby.map(p => p.id)).toEqual(['p1', 'p2', 'p3', 'p4']);
    room = startGame(room, deck, seededRng(1)).room;
    expect(room.game!.players.map(p => p.id)).not.toContain('h');
    expect(Object.keys(room.game!.roles)).toHaveLength(4);
  });

  it('pode trocar de modo no lobby, mas não com partida em andamento', () => {
    let room = roomWith(4, false);
    room = setHostPlays(room, true).room;
    expect(room.lobby[0]).toEqual(host);
    expect(room.connected).toContain('h');
    room = setHostPlays(room, false).room;
    expect(room.lobby.some(p => p.id === 'h')).toBe(false);

    room = startGame(room, deck, seededRng(2)).room;
    expect(() => setHostPlays(room, true)).toThrow();
  });

  it('a restauração mantém o modo observador', () => {
    const room = roomWith(3, false);
    const back = restoreRoom(serializeRoom(room))!;
    expect(back.hostPlays).toBe(false);
    expect(back.connected).toEqual([]);
  });
});

describe('publicView (tela do hub)', () => {
  it('mostra a mesa e as acusações, mas nunca papéis nem solução antes do fim', () => {
    const room = startGame(roomWith(6, false), deck, seededRng(3)).room;
    const g = solved(room.game!);
    const v = publicView(g);
    expect(v.table).toHaveLength(6);
    expect(v.allRoles).toBeUndefined();
    expect(v.solution).toBeUndefined();
    expect(JSON.stringify(v)).not.toContain('murderer');
  });

  it('revela tudo quando a partida termina', () => {
    const room = startGame(roomWith(4, false), deck, seededRng(4)).room;
    const g = solved(room.game!);
    const ended = hostEndGame({ ...room, game: g }).room.game!;
    const v = publicView(ended);
    expect(v.allRoles).toEqual(g.roles);
    expect(v.solution).toEqual(g.solution);
    expect(v.endReason).toBe('time-up');
  });
});

describe('histórico de acusações', () => {
  it('fica no estado e aparece na visão de todos', () => {
    const g = solved(drawGame(
      ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, name: id.toUpperCase() })),
      { useAccomplice: false, useWitness: false }, deck, seededRng(5),
    ));
    const m = playerWithRole(g, 'murderer')!;
    const accuser = Object.keys(g.roles).find(id => g.roles[id] === 'investigator')!;
    const target = Object.keys(g.hands).find(id => id !== m && id !== accuser)!;
    const pick = { meansId: g.hands[target].means[0].id, clueId: g.hands[target].clues[0].id };
    const after = accuse(g, accuser, target, pick).state;
    expect(after.accusations).toEqual([{ accuserId: accuser, targetId: target, pick, correct: false }]);
    for (const id of Object.keys(after.roles)) expect(viewFor(after, id).accusations).toHaveLength(1);
    expect(publicView(after).accusations).toHaveLength(1);
  });
});

describe('remover jogador', () => {
  it('tira do lobby, invalida o token e avisa o removido', () => {
    const room = roomWith(3);
    const r = removePlayer(room, 'p2');
    expect(r.room.lobby.map(p => p.id)).toEqual(['h', 'p1', 'p3']);
    expect(Object.values(r.room.tokens)).not.toContain('p2');
    expect(r.out[0]).toEqual({ to: 'p2', msg: { v: 1, type: 'kicked' } });
    // Voltar com o token antigo vira entrada nova (com outro id).
    const back = handleJoin(r.room, { v: 1, type: 'join', name: 'J2', token: 'tok-2' }, 'p9', 'tok-9');
    expect(back.playerId).toBe('p9');
  });

  it('não remove o anfitrião nem quem está numa partida em andamento', () => {
    const room = roomWith(4);
    expect(() => removePlayer(room, 'h')).toThrow();
    const started = startGame(room, deck, seededRng(6)).room;
    expect(() => removePlayer(started, 'p1')).toThrow();
  });
});

describe('fim por tempo esgotado', () => {
  it('o Perito pode encerrar pela mensagem end-time-up; os outros não', () => {
    let room = startGame(roomWith(4), deck, seededRng(7)).room;
    room = { ...room, game: solved(room.game!) };
    const forensic = playerWithRole(room.game!, 'forensic')!;
    const other = room.game!.players.find(p => p.id !== forensic)!.id;
    expect(isClientMessage({ v: 1, type: 'end-time-up' })).toBe(true);

    const denied = handleGameMessage(room, other, { v: 1, type: 'end-time-up' });
    expect(denied.room.game!.phase).toBe('investigation');
    expect(denied.out[0].msg.type).toBe('error');

    const ok = handleGameMessage(room, forensic, { v: 1, type: 'end-time-up' });
    expect(ok.room.game!.phase).toBe('ended');
    expect(ok.room.game!.winner).toBe('murderer');
  });
});
