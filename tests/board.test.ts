import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyGravity,
  createBoard,
  createPlayableBoard,
  findMatches,
  hasPossibleMove,
  isValidSwap,
  refill,
  resolveCascade,
  shuffle,
  swap,
} from '../assets/scripts/board.ts';
import type { Board } from '../assets/scripts/board.ts';

/** Gerador previsível: a mesma semente produz sempre a mesma sequência. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

test('o tabuleiro começa cheio e sem combinações', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const board = createBoard(8, 7, 3, seeded(seed));
    assert.equal(board.length, 8);
    assert.ok(board.every((row) => row.length === 7));
    assert.ok(board.flat().every((cell) => cell !== null && cell >= 0 && cell < 3));
    assert.deepEqual(findMatches(board), []);
  }
});

test('recusa menos de 3 tipos de peça', () => {
  assert.throws(() => createBoard(8, 8, 2));
});

test('encontra combinação horizontal no fim da linha', () => {
  const board: Board = [
    [0, 1, 1, 1],
    [1, 0, 2, 0],
  ];
  assert.deepEqual(findMatches(board), [
    { row: 0, col: 1 },
    { row: 0, col: 2 },
    { row: 0, col: 3 },
  ]);
});

test('encontra combinação vertical', () => {
  const board: Board = [
    [2, 0],
    [2, 1],
    [2, 0],
  ];
  assert.equal(findMatches(board).length, 3);
});

test('em formato de L, a peça do canto conta uma vez só', () => {
  const board: Board = [
    [1, 1, 1],
    [1, 0, 2],
    [1, 2, 0],
  ];
  assert.equal(findMatches(board).length, 5);
});

test('células vazias não formam combinação', () => {
  assert.deepEqual(findMatches([[null, null, null]]), []);
});

test('swap não altera o tabuleiro original', () => {
  const board: Board = [[0, 1]];
  assert.deepEqual(swap(board, { row: 0, col: 0 }, { row: 0, col: 1 }), [[1, 0]]);
  assert.deepEqual(board, [[0, 1]]);
});

test('a troca só vale entre vizinhas e se formar combinação', () => {
  const board: Board = [
    [1, 1, 0, 1],
    [2, 0, 2, 0],
  ];
  assert.equal(isValidSwap(board, { row: 0, col: 2 }, { row: 0, col: 3 }), true);
  assert.equal(isValidSwap(board, { row: 0, col: 0 }, { row: 1, col: 0 }), false);
  assert.equal(isValidSwap(board, { row: 0, col: 0 }, { row: 0, col: 2 }), false);
});

test('applyGravity: as peças caem para ocupar as células vazias', () => {
  const board: Board = [
    [1, 2],
    [null, 0],
    [2, null],
    [null, 1],
  ];
  assert.deepEqual(applyGravity(board), [
    [null, null],
    [null, 2],
    [1, 0],
    [2, 1],
  ]);
});

test('applyGravity: a ordem das peças na coluna é mantida', () => {
  const board: Board = [[0], [null], [1], [null], [2], [null]];
  assert.deepEqual(applyGravity(board), [[null], [null], [null], [0], [1], [2]]);
});

test('applyGravity: o tabuleiro original não é alterado', () => {
  const board: Board = [[1], [null]];
  applyGravity(board);
  assert.deepEqual(board, [[1], [null]]);
});

test('applyGravity: colunas cheias ou totalmente vazias ficam iguais', () => {
  const board: Board = [
    [0, null],
    [1, null],
  ];
  assert.deepEqual(applyGravity(board), board);
  assert.deepEqual(applyGravity([]), []);
});

/** Devolve os valores em ordem e falha se o código sortear mais do que o esperado. */
function sequence(...values: number[]): () => number {
  return () => {
    const value = values.shift();
    if (value === undefined) throw new Error('Sorteio a mais');
    return value;
  };
}

test('refill: preenche só as células vazias, sem alterar o original', () => {
  const board: Board = [
    [null, 2],
    [1, null],
  ];
  assert.deepEqual(refill(board, 4, sequence(0, 0.99)), [
    [0, 2],
    [1, 3],
  ]);
  assert.deepEqual(board, [
    [null, 2],
    [1, null],
  ]);
});

test('resolveCascade: sem combinação, não há rodadas', () => {
  assert.deepEqual(resolveCascade([[0, 1, 2]], 3, sequence()), []);
});

test('resolveCascade: a queda pode formar uma segunda combinação', () => {
  const board: Board = [
    [1, 2, 0],
    [0, 1, 2],
    [0, 2, 0],
    [0, 1, 1],
  ];
  // Somem os três 0 da primeira coluna, e o 1 cai ao lado dos outros dois.
  const steps = resolveCascade(board, 3, sequence(0, 0.5, 0, 0.5, 0, 0.5));
  assert.equal(steps.length, 2);
  assert.deepEqual(steps[0].matches, [
    { row: 1, col: 0 },
    { row: 2, col: 0 },
    { row: 3, col: 0 },
  ]);
  assert.deepEqual(steps[0].fallen, [
    [null, 2, 0],
    [null, 1, 2],
    [null, 2, 0],
    [1, 1, 1],
  ]);
  assert.deepEqual(steps[1].matches, [
    { row: 3, col: 0 },
    { row: 3, col: 1 },
    { row: 3, col: 2 },
  ]);
  assert.deepEqual(steps[1].refilled, [
    [1, 0, 1],
    [0, 2, 0],
    [1, 1, 2],
    [0, 2, 0],
  ]);
  assert.deepEqual(board[0], [1, 2, 0]);
});

test('resolveCascade: termina cheio e sem combinações', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const random = seeded(seed);
    const start = refill(Array.from({ length: 8 }, () => Array(8).fill(null)), 5, random);
    const final = resolveCascade(start, 5, random).at(-1)?.refilled ?? start;
    assert.ok(final.flat().every((cell) => cell !== null));
    assert.deepEqual(findMatches(final), []);
  }
});

test('hasPossibleMove: encontra jogada horizontal e vertical', () => {
  assert.equal(hasPossibleMove([[1, 1, 0, 1]]), true);
  assert.equal(hasPossibleMove([[1], [1], [0], [1]]), true);
});

test('hasPossibleMove: reconhece um tabuleiro travado', () => {
  const board: Board = [
    [0, 1, 2, 3],
    [2, 3, 0, 1],
    [0, 1, 2, 3],
    [2, 3, 0, 1],
  ];
  assert.deepEqual(findMatches(board), []);
  assert.equal(hasPossibleMove(board), false);
  assert.equal(hasPossibleMove([]), false);
});

test('createPlayableBoard: começa sem combinações e com jogada', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const board = createPlayableBoard(4, 4, 6, seeded(seed));
    assert.deepEqual(findMatches(board), []);
    assert.equal(hasPossibleMove(board), true);
  }
});

test('shuffle: destrava o tabuleiro mantendo as mesmas peças', () => {
  const stuck: Board = [
    [0, 1, 2, 3],
    [2, 3, 0, 1],
    [0, 1, 2, 3],
    [2, 3, 0, 1],
  ];
  const next = shuffle(stuck, seeded(7));
  assert.ok(next);
  assert.deepEqual(findMatches(next), []);
  assert.equal(hasPossibleMove(next), true);
  assert.deepEqual(next.flat().sort(), stuck.flat().sort());
});

test('shuffle: devolve null quando não há como destravar', () => {
  assert.equal(shuffle([[0, 1, 2]], seeded(1)), null);
});
