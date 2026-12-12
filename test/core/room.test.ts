import { describe, expect, it } from 'vitest';
import { createRoom, handleDisconnect, handleGameMessage, handleJoin, restoreRoom, serializeRoom, setConfig, startGame } from '../../src/app/core/room';
import { deckFromNames } from '../../src/app/core/deck';
import { seededRng } from '../../src/app/core/rng';
import { isClientMessage } from '../../src/app/core/protocol';
import cards from '../../src/app/core/cartas.exemplo.json';

const deck = deckFromNames(cards);

function roomWith(n: number) {
  let room = createRoom('ABCD', { id: 'h', name: 'Anfitrião' }, 'tok-h');
  for (let i = 1; i < n; i++) {
    room = handleJoin(room, { v: 1, type: 'join', name: `Jogador ${i}` }, `p${i}`, `tok-${i}`).room;
  }
  return room;
}

describe('sala no host', () => {
  it('recusa nome repetido, ignorando maiúsculas', () => {
    const r = handleJoin(roomWith(3), { v: 1, type: 'join', name: 'jogador 1' }, 'x', 'tok-x');
    expect(r.out[0].msg).toEqual({ v: 1, type: 'rejected', reason: 'name-taken' });
    expect(r.room.lobby).toHaveLength(3);
  });

  it('quem recarrega a página volta com o mesmo id e recebe a própria visão', () => {
    let room = setConfig(roomWith(6), { useAccomplice: true, useWitness: true }).room;
    room = startGame(room, deck, seededRng(1)).room;
    room = handleDisconnect(room, 'p2').room;
    const back = handleJoin(room, { v: 1, type: 'join', name: 'qualquer', token: 'tok-2' }, 'novo', 'tok-novo');
    expect(back.playerId).toBe('p2');
    expect(back.room.lobby).toHaveLength(6);
    expect(back.out.some(o => o.to === 'p2' && o.msg.type === 'view')).toBe(true);
  });

  it('quem chega no meio da partida fica na sala para a próxima', () => {
    const room = startGame(roomWith(5), deck, seededRng(2)).room;
    const r = handleJoin(room, { v: 1, type: 'join', name: 'Atrasado' }, 'late', 'tok-late');
    expect(r.out.some(o => o.msg.type === 'rejected' && o.msg.reason === 'game-in-progress')).toBe(true);
    expect(r.room.game!.roles.late).toBeUndefined();
    expect(r.room.lobby.some(p => p.id === 'late')).toBe(true);
  });

  it('cada jogador recebe só a própria visão', () => {
    const { out } = startGame(roomWith(7), deck, seededRng(3));
    const views = out.filter(o => o.msg.type === 'view');
    expect(views).toHaveLength(7);
    for (const o of views) {
      if (o.msg.type === 'view') expect(o.msg.view.you).toBe(o.to);
    }
  });

  it('erro de regra volta só para quem mandou', () => {
    const room = startGame(roomWith(5), deck, seededRng(4)).room;
    const inv = Object.keys(room.game!.roles).find(id => room.game!.roles[id] === 'investigator')!;
    const r = handleGameMessage(room, inv, { v: 1, type: 'choose-solution', solution: { meansId: 'M-001', clueId: 'P-001' } });
    expect(r.out).toEqual([{ to: inv, msg: { v: 1, type: 'error', code: 'not-murderer', message: expect.any(String) } }]);
  });

  it('salva e restaura a sala do host (aba fechada)', () => {
    const room = startGame(roomWith(5), deck, seededRng(5)).room;
    const restored = restoreRoom(serializeRoom(room))!;
    expect(restored.game).toEqual(room.game);
    expect(restored.connected).toEqual(['h']);
    expect(restoreRoom('lixo')).toBeNull();
  });
});

describe('isClientMessage', () => {
  it('aceita mensagens válidas e recusa o resto', () => {
    expect(isClientMessage({ v: 1, type: 'join', name: 'Ana' })).toBe(true);
    expect(isClientMessage({ v: 1, type: 'join', name: '   ' })).toBe(false);
    expect(isClientMessage({ v: 2, type: 'ping' })).toBe(false);
    expect(isClientMessage({ v: 1, type: 'accuse', targetId: 'p1', pick: { meansId: 'M-001' } })).toBe(false);
    expect(isClientMessage({ v: 1, type: 'hack' })).toBe(false);
    expect(isClientMessage(null)).toBe(false);
  });
});
