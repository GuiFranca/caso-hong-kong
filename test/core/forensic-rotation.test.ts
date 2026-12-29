import { describe, expect, it } from 'vitest';
import { createRoom, handleDisconnect, handleJoin, hostEndGame, restoreRoom, RoomState, serializeRoom, setConfig, startGame } from '../../src/app/core/room';
import { playerWithRole } from '../../src/app/core/game';
import { deckFromNames } from '../../src/app/core/deck';
import { cryptoRng, Rng, seededRng } from '../../src/app/core/rng';

const deck = deckFromNames({ means: ['Faca'], clues: ['Chave'] });

function roomOf(n: number): RoomState {
  let room = createRoom('ABCDE', { id: 'p0', name: 'J0' }, 't0');
  for (let i = 1; i < n; i++) room = handleJoin(room, { v: 1, type: 'join', name: `J${i}` }, `p${i}`, `t${i}`).room;
  return setConfig(room, { ...room.config, withCards: false }).room;
}
function play(room: RoomState, rng: Rng): { room: RoomState; forensic: string } {
  const r = hostEndGame(startGame(room, deck, rng).room).room;
  return { room: r, forensic: playerWithRole(r.game!, 'forensic')! };
}
function playMany(room: RoomState, times: number, rng: Rng) {
  const seq: string[] = [];
  for (let i = 0; i < times; i++) { const r = play(room, rng); room = r.room; seq.push(r.forensic); }
  return { room, seq };
}

describe('rodízio do Perito', () => {
  it('todos são Perito uma vez antes de alguém repetir, em vários rodízios', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const { seq } = playMany(roomOf(6), 18, seededRng(seed));
      for (const i of [0, 6, 12]) expect(new Set(seq.slice(i, i + 6)).size).toBe(6);
      for (let i = 1; i < seq.length; i++) expect(seq[i]).not.toBe(seq[i - 1]);
    }
  });
  it('a ordem continua sorteada: qualquer um pode ser o primeiro', () => {
    const first = new Set(Array.from({ length: 200 }, () => play(roomOf(5), cryptoRng()).forensic));
    expect(first.size).toBe(5);
  });
  it('quem entra depois ainda não foi, então entra no rodízio', () => {
    let { room } = playMany(roomOf(4), 4, seededRng(1));
    room = handleJoin(room, { v: 1, type: 'join', name: 'Nova' }, 'novo', 'tn').room;
    expect(play(room, seededRng(2)).forensic).toBe('novo');
  });
  it('quem está desconectado não trava o rodízio, e ainda tem a vez ao voltar', () => {
    let { room, seq } = playMany(roomOf(5), 3, seededRng(3));
    const pending = room.lobby.map(p => p.id).filter(id => !seq.includes(id));
    room = handleDisconnect(room, pending[0]).room;
    let r = play(room, seededRng(4));
    expect(r.forensic).toBe(pending[1]);
    room = handleJoin(r.room, { v: 1, type: 'join', name: 'x', token: `t${pending[0].slice(1)}` }, 'a', 'b').room;
    r = play(room, seededRng(5));
    expect(r.forensic).toBe(pending[0]);
  });
  it('sobrevive a recarregar o celular do anfitrião; salas antigas contam o último Perito', () => {
    const { room, seq } = playMany(roomOf(5), 2, seededRng(6));
    expect(restoreRoom(serializeRoom(room))!.pastForensics).toEqual(seq);
    const old = JSON.parse(serializeRoom(room));
    delete old.room.pastForensics;
    expect(restoreRoom(JSON.stringify(old))!.pastForensics).toEqual([seq[1]]);
  });
  it('desligado, o Perito pode repetir', () => {
    const base = roomOf(4);
    const room = setConfig(base, { ...base.config, rotateForensic: false }).room;
    const { seq } = playMany(room, 60, seededRng(7));
    expect(seq.some((f, i) => i > 0 && f === seq[i - 1])).toBe(true);
  });
});
