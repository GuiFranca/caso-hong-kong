import { describe, expect, it } from 'vitest';
import { createRoom, handleGameMessage, handleJoin, hostEndGame, startGame } from '../../src/app/core/room';
import { playerWithRole, viewFor } from '../../src/app/core/game';
import { deckFromNames } from '../../src/app/core/deck';
import { seededRng } from '../../src/app/core/rng';

const deck = deckFromNames({ means: ['Faca'], clues: ['Chave'] });

function room6() {
  let room = createRoom('ABCDE', { id: 'h', name: 'Ana' }, 'tok-h');
  for (const [i, n] of ['Bia', 'Caio', 'Duda', 'Edu', 'Fê'].entries()) {
    room = handleJoin(room, { v: 1, type: 'join', name: n }, `p${i + 1}`, `tok-${i + 1}`).room;
  }
  return { ...room, config: { withCards: false, useAccomplice: true, useWitness: true } };
}

describe('encerrar e começar nova partida com os mesmos jogadores', () => {
  it('encerrar mostra o papel de cada um para todos', () => {
    let room = startGame(room6(), deck, seededRng(1)).room;
    const r = hostEndGame(room);
    room = r.room;
    expect(room.game!.phase).toBe('ended');
    // Cada jogador recebe a visão com todos os papéis.
    const views = r.out.filter(o => o.msg.type === 'view');
    expect(views).toHaveLength(6);
    for (const o of views) {
      if (o.msg.type === 'view') expect(o.msg.view.allRoles).toEqual(room.game!.roles);
    }
  });

  it('nova partida: mesmos jogadores e tokens, ninguém precisa entrar de novo, papéis sorteados de novo', () => {
    let room = startGame(room6(), deck, seededRng(2)).room;
    const firstRoles = room.game!.roles;
    room = hostEndGame(room).room;
    const before = { lobby: room.lobby, tokens: room.tokens };

    const r = startGame(room, deck, seededRng(99));
    room = r.room;
    expect(room.lobby).toEqual(before.lobby);
    expect(room.tokens).toEqual(before.tokens);
    expect(room.game!.phase).toBe('investigation');
    expect(Object.keys(room.game!.roles).sort()).toEqual(Object.keys(firstRoles).sort());
    expect(room.game!.roles).not.toEqual(firstRoles);
    // Todos recebem a visão nova, sem segredos da partida anterior.
    expect(r.out.filter(o => o.msg.type === 'view')).toHaveLength(6);
    const inv = Object.keys(room.game!.roles).find(id => room.game!.roles[id] === 'investigator')!;
    expect(viewFor(room.game!, inv).allRoles).toBeUndefined();
  });

  it('quem recarrega depois da nova partida volta com o papel novo', () => {
    let room = startGame(room6(), deck, seededRng(3)).room;
    room = hostEndGame(room).room;
    room = startGame(room, deck, seededRng(4)).room;
    const back = handleJoin(room, { v: 1, type: 'join', name: 'Bia', token: 'tok-1' }, 'x', 'y');
    expect(back.playerId).toBe('p1');
    const view = back.out.find(o => o.to === 'p1' && o.msg.type === 'view');
    expect(view && view.msg.type === 'view' && view.msg.view.role).toBe(room.game!.roles['p1']);
  });

  it('o Perito também pode encerrar, e o anfitrião sorteia de novo', () => {
    let room = startGame(room6(), deck, seededRng(5)).room;
    const f = playerWithRole(room.game!, 'forensic')!;
    room = handleGameMessage(room, f, { v: 1, type: 'end-time-up' }).room;
    expect(room.game!.phase).toBe('ended');
    room = startGame(room, deck, seededRng(6)).room;
    expect(room.game!.phase).toBe('investigation');
  });
});
