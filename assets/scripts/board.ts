// Regras do tabuleiro, sem nenhuma dependência da engine.

/** Tipo da peça (0, 1, 2...) ou null quando a célula está vazia. */
export type Cell = number | null;

/** Acesso sempre como board[row][col]; a linha 0 é a de cima. */
export type Board = Cell[][];

export interface Position {
  row: number;
  col: number;
}

/** Devolve um número em [0, 1). Nos testes, trocamos por um gerador previsível. */
export type Random = () => number;

const MIN_MATCH = 3;

/** Cria um tabuleiro cheio que não começa com nenhuma combinação pronta. */
export function createBoard(
  rows: number,
  cols: number,
  kinds: number,
  random: Random = Math.random,
): Board {
  // A peça de cima e a da esquerda podem proibir um tipo cada.
  // Com 3 tipos sempre sobra pelo menos uma opção.
  if (kinds < 3) {
    throw new Error('São necessários pelo menos 3 tipos de peça');
  }

  const board: Board = [];
  for (let row = 0; row < rows; row++) {
    board.push([]);
    for (let col = 0; col < cols; col++) {
      const options: number[] = [];
      for (let kind = 0; kind < kinds; kind++) {
        const matchesLeft =
          col >= 2 && board[row][col - 1] === kind && board[row][col - 2] === kind;
        const matchesUp =
          row >= 2 && board[row - 1][col] === kind && board[row - 2][col] === kind;
        if (!matchesLeft && !matchesUp) options.push(kind);
      }
      board[row].push(options[Math.floor(random() * options.length)]);
    }
  }
  return board;
}

/** Só é possível trocar peças vizinhas na horizontal ou na vertical. */
export function areAdjacent(a: Position, b: Position): boolean {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;
}

/** Devolve um novo tabuleiro com as duas peças trocadas. */
export function swap(board: Board, a: Position, b: Position): Board {
  const next = board.map((row) => [...row]);
  next[a.row][a.col] = board[b.row][b.col];
  next[b.row][b.col] = board[a.row][a.col];
  return next;
}

/** Devolve as posições que fazem parte de alguma combinação, sem repetir. */
export function findMatches(board: Board): Position[] {
  const rows = board.length;
  const cols = rows > 0 ? board[0].length : 0;
  const matched = board.map((row) => row.map(() => false));

  // Percorre uma linha ou coluna e marca as sequências de peças iguais.
  const scan = (length: number, at: (index: number) => Position): void => {
    let start = 0;
    for (let i = 1; i <= length; i++) {
      const first = at(start);
      const kind = board[first.row][first.col];
      if (i < length) {
        const current = at(i);
        if (board[current.row][current.col] === kind) continue;
      }
      if (kind !== null && i - start >= MIN_MATCH) {
        for (let j = start; j < i; j++) {
          const { row, col } = at(j);
          matched[row][col] = true;
        }
      }
      start = i;
    }
  };

  for (let row = 0; row < rows; row++) scan(cols, (col) => ({ row, col }));
  for (let col = 0; col < cols; col++) scan(rows, (row) => ({ row, col }));

  const result: Position[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      if (matched[row][col]) result.push({ row, col });
    }
  }
  return result;
}

/** Uma troca só vale se as peças forem vizinhas e ela formar uma combinação. */
export function isValidSwap(board: Board, a: Position, b: Position): boolean {
  return areAdjacent(a, b) && findMatches(swap(board, a, b)).length > 0;
}

/** Devolve um novo tabuleiro com as peças caídas e os espaços vazios no topo. */
export function applyGravity(board: Board): Board {
  const next: Board = board.map((row) => row.map(() => null));
  const cols = board.length > 0 ? board[0].length : 0;

  for (let col = 0; col < cols; col++) {
    // Próxima linha livre, de baixo para cima.
    let target = board.length - 1;
    for (let row = board.length - 1; row >= 0; row--) {
      const cell = board[row][col];
      if (cell === null) continue;
      next[target][col] = cell;
      target--;
    }
  }
  return next;
}

/** Devolve um novo tabuleiro com uma peça sorteada em cada célula vazia. */
export function refill(board: Board, kinds: number, random: Random = Math.random): Board {
  return board.map((row) =>
    row.map((cell) => (cell === null ? Math.floor(random() * kinds) : cell)),
  );
}

/** Uma rodada da cascata, com o que a tela precisa para animar cada momento. */
export interface CascadeStep {
  /** Peças que somem. */
  matches: Position[];
  /** Tabuleiro depois da queda, ainda com espaços vazios no topo. */
  fallen: Board;
  /** Tabuleiro depois que as peças novas entram. */
  refilled: Board;
}

/**
 * Repete combinação, queda e reposição até não sobrar nenhuma combinação.
 * O tabuleiro final é o `refilled` da última rodada; sem rodadas, nada mudou.
 */
export function resolveCascade(
  board: Board,
  kinds: number,
  random: Random = Math.random,
): CascadeStep[] {
  const steps: CascadeStep[] = [];
  let current = board;
  let matches = findMatches(current);

  while (matches.length > 0) {
    const cleared = current.map((row) => [...row]);
    for (const { row, col } of matches) cleared[row][col] = null;

    const fallen = applyGravity(cleared);
    const refilled = refill(fallen, kinds, random);
    steps.push({ matches, fallen, refilled });

    current = refilled;
    matches = findMatches(current);
  }
  return steps;
}

/**
 * Diz se ainda existe alguma troca válida.
 * Espera um tabuleiro estável, ou seja, sem combinações prontas.
 */
export function hasPossibleMove(board: Board): boolean {
  for (let row = 0; row < board.length; row++) {
    for (let col = 0; col < board[row].length; col++) {
      // Direita e baixo bastam: as outras direções repetiriam os mesmos pares.
      const from = { row, col };
      const right = { row, col: col + 1 };
      const down = { row: row + 1, col };
      if (right.col < board[row].length && isValidSwap(board, from, right)) return true;
      if (down.row < board.length && isValidSwap(board, from, down)) return true;
    }
  }
  return false;
}

const MAX_ATTEMPTS = 1000;

/** Cria um tabuleiro sem combinações prontas e com pelo menos uma jogada. */
export function createPlayableBoard(
  rows: number,
  cols: number,
  kinds: number,
  random: Random = Math.random,
): Board {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const board = createBoard(rows, cols, kinds, random);
    if (hasPossibleMove(board)) return board;
  }
  throw new Error('Não foi possível criar um tabuleiro com jogadas');
}

/**
 * Embaralha as peças até haver jogada e nenhuma combinação pronta.
 * Devolve null se não conseguir, o que pode acontecer com poucas peças.
 */
export function shuffle(board: Board, random: Random = Math.random): Board | null {
  const cols = board.length > 0 ? board[0].length : 0;
  const cells = board.reduce<Cell[]>((all, row) => all.concat(row), []);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // Fisher-Yates: todas as ordens têm a mesma chance.
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }
    const next = board.map((_, row) => cells.slice(row * cols, (row + 1) * cols));
    if (findMatches(next).length === 0 && hasPossibleMove(next)) return next;
  }
  return null;
}
