import {
  _decorator,
  CCInteger,
  Color,
  Component,
  EventTouch,
  Graphics,
  Label,
  Mask,
  Node,
  ResolutionPolicy,
  Tween,
  tween,
  UITransform,
  Vec3,
  view,
} from 'cc';
import {
  areAdjacent,
  Board,
  CascadeStep,
  createPlayableBoard,
  hasPossibleMove,
  isValidSwap,
  Position,
  resolveCascade,
  shuffle,
  swap,
} from './board';
import { createNode, createPiece, MAX_KINDS } from './pieceView';

const { ccclass, property } = _decorator;

/** Só aceitamos jogadas em `waiting`; é isso que impede toques durante a animação. */
type GameState = 'waiting' | 'animating' | 'gameOver';

const SCREEN_WIDTH = 720;
const SCREEN_HEIGHT = 1280;
const BOARD_WIDTH = 680;
/** Bem maior que a tela, para cobrir também as sobras laterais em monitores largos. */
const OVERLAY_SIZE = 5000;
const POINTS_PER_PIECE = 10;

const SWAP_TIME = 0.15;
const CLEAR_TIME = 0.18;
const FALL_TIME_PER_ROW = 0.07;

@ccclass('GameBoard')
export class GameBoard extends Component {
  @property({ type: CCInteger, min: 3 })
  rows = 8;

  @property({ type: CCInteger, min: 3 })
  cols = 8;

  @property({ type: CCInteger, min: 3, max: MAX_KINDS })
  kinds = 6;

  @property({ type: CCInteger, min: 1 })
  moves = 20;

  private state: GameState = 'waiting';
  private board: Board = [];
  private pieces: (Node | null)[][] = [];
  private score = 0;
  private movesLeft = 0;

  private cellSize = 0;
  private boardNode!: Node;
  private scoreLabel!: Label;
  private movesLabel!: Label;
  private messageLabel!: Label;
  private gameOverNode!: Node;
  private resultLabel!: Label;

  /** Peça marcada com um toque, esperando o toque na vizinha. */
  private selected: Position | null = null;
  /** Peça onde o dedo encostou, para reconhecer o arrasto. */
  private touchStart: Position | null = null;

  onLoad(): void {
    view.setDesignResolutionSize(SCREEN_WIDTH, SCREEN_HEIGHT, ResolutionPolicy.SHOW_ALL);
    this.cellSize = BOARD_WIDTH / this.cols;
    this.buildScreen();
    this.startGame();
  }

  private startGame(): void {
    this.board = createPlayableBoard(this.rows, this.cols, this.kinds);
    this.score = 0;
    this.movesLeft = this.moves;
    this.selected = null;
    this.touchStart = null;
    this.gameOverNode.active = false;
    this.drawBoard();
    this.updateHud();
    this.state = 'waiting';
  }

  // ---------- Entrada ----------

  private onTouchStart(event: EventTouch): void {
    if (this.state !== 'waiting') return;
    this.touchStart = this.cellAt(event);
  }

  private onTouchMove(event: EventTouch): void {
    if (this.state !== 'waiting' || !this.touchStart) return;
    const start = event.getUIStartLocation();
    const now = event.getUILocation();
    const dx = now.x - start.x;
    const dy = now.y - start.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < this.cellSize / 2) return;

    const from = this.touchStart;
    const to =
      Math.abs(dx) > Math.abs(dy)
        ? { row: from.row, col: from.col + Math.sign(dx) }
        : { row: from.row - Math.sign(dy), col: from.col };
    this.touchStart = null;
    this.select(null);
    if (this.isInside(to)) this.playMove(from, to);
  }

  private onTouchEnd(event: EventTouch): void {
    const start = this.touchStart;
    this.touchStart = null;
    if (this.state !== 'waiting' || !start) return;

    const cell = this.cellAt(event);
    if (!cell || cell.row !== start.row || cell.col !== start.col) return;

    const previous = this.selected;
    if (previous && areAdjacent(previous, cell)) {
      this.select(null);
      this.playMove(previous, cell);
    } else if (previous && previous.row === cell.row && previous.col === cell.col) {
      this.select(null);
    } else {
      this.select(cell);
    }
  }

  private onTouchCancel(): void {
    this.touchStart = null;
  }

  private select(cell: Position | null): void {
    if (this.selected) this.pieceAt(this.selected).setScale(1, 1, 1);
    this.selected = cell;
    if (cell) this.pieceAt(cell).setScale(1.2, 1.2, 1);
  }

  // ---------- Jogada ----------

  private async playMove(a: Position, b: Position): Promise<void> {
    this.state = 'animating';
    await this.animateSwap(a, b);

    if (!isValidSwap(this.board, a, b)) {
      await this.animateSwap(a, b);
      this.state = 'waiting';
      return;
    }

    this.movesLeft--;
    this.updateHud();
    this.board = swap(this.board, a, b);

    // As regras já resolveram tudo; daqui em diante só mostramos cada rodada.
    const steps = resolveCascade(this.board, this.kinds);
    for (let i = 0; i < steps.length; i++) {
      this.score += steps[i].matches.length * POINTS_PER_PIECE * (i + 1);
      this.updateHud();
      await this.animateStep(steps[i]);
      this.board = steps[i].refilled;
    }

    if (this.movesLeft === 0) {
      this.endGame();
      return;
    }
    if (!hasPossibleMove(this.board)) await this.reshuffle();
    this.state = 'waiting';
  }

  private async reshuffle(): Promise<void> {
    this.messageLabel.string = 'Sem jogadas! Embaralhando...';
    await this.run(tween(this.boardNode).delay(0.8).to(0.2, { scale: new Vec3(0, 1, 1) }));
    this.board = shuffle(this.board) ?? createPlayableBoard(this.rows, this.cols, this.kinds);
    this.drawBoard();
    await this.run(tween(this.boardNode).to(0.2, { scale: new Vec3(1, 1, 1) }));
    this.messageLabel.string = '';
  }

  private endGame(): void {
    this.state = 'gameOver';
    this.resultLabel.string = `${this.score} pontos`;
    this.gameOverNode.active = true;
  }

  // ---------- Animações ----------

  private async animateSwap(a: Position, b: Position): Promise<void> {
    const pieceA = this.pieceAt(a);
    const pieceB = this.pieceAt(b);
    this.pieces[a.row][a.col] = pieceB;
    this.pieces[b.row][b.col] = pieceA;
    await Promise.all([
      this.run(tween(pieceA).to(SWAP_TIME, { position: this.positionOf(b) })),
      this.run(tween(pieceB).to(SWAP_TIME, { position: this.positionOf(a) })),
    ]);
  }

  private async animateStep(step: CascadeStep): Promise<void> {
    await Promise.all(
      step.matches.map((cell) =>
        this.run(tween(this.pieceAt(cell)).to(CLEAR_TIME, { scale: new Vec3(0, 0, 1) })),
      ),
    );
    for (const cell of step.matches) {
      this.pieceAt(cell).destroy();
      this.pieces[cell.row][cell.col] = null;
    }

    const falls: Promise<void>[] = [];
    for (let col = 0; col < this.cols; col++) {
      // Mesmo percurso do applyGravity, só que movendo os nós.
      let target = this.rows - 1;
      for (let row = this.rows - 1; row >= 0; row--) {
        const piece = this.pieces[row][col];
        if (!piece) continue;
        if (target !== row) {
          this.pieces[target][col] = piece;
          this.pieces[row][col] = null;
          falls.push(this.animateFall(piece, { row: target, col }, target - row));
        }
        target--;
      }

      // As peças novas nascem acima do tabuleiro, escondidas pela máscara.
      const missing = target + 1;
      for (let row = 0; row < missing; row++) {
        const piece = this.addPiece(step.refilled, { row, col });
        piece.setPosition(this.positionOf({ row: row - missing, col }));
        falls.push(this.animateFall(piece, { row, col }, missing));
      }
    }
    await Promise.all(falls);
  }

  private animateFall(piece: Node, to: Position, distance: number): Promise<void> {
    const time = FALL_TIME_PER_ROW * distance + 0.1;
    return this.run(tween(piece).to(time, { position: this.positionOf(to) }, { easing: 'quadIn' }));
  }

  /** Inicia a animação e devolve uma Promise que termina junto com ela. */
  private run(animation: Tween<Node>): Promise<void> {
    return new Promise((resolve) => animation.call(() => resolve()).start());
  }

  // ---------- Tela ----------

  private buildScreen(): void {
    this.scoreLabel = this.addLabel(this.node, 'Score', -170, 500, 44);
    this.movesLabel = this.addLabel(this.node, 'Moves', 170, 500, 44);
    this.messageLabel = this.addLabel(this.node, 'Message', 0, 420, 32);

    const width = BOARD_WIDTH;
    const height = this.cellSize * this.rows;
    const background = createNode('Background', this.node, width, height);
    const graphics = background.addComponent(Graphics);
    graphics.fillColor = new Color(44, 48, 78);
    graphics.roundRect(-width / 2 - 10, -height / 2 - 10, width + 20, height + 20, 20);
    graphics.fill();

    this.boardNode = createNode('Board', this.node, width, height);
    this.boardNode.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
    this.boardNode.on(Node.EventType.TOUCH_START, this.onTouchStart, this);
    this.boardNode.on(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
    this.boardNode.on(Node.EventType.TOUCH_END, this.onTouchEnd, this);
    this.boardNode.on(Node.EventType.TOUCH_CANCEL, this.onTouchCancel, this);

    this.buildGameOver();
  }

  private buildGameOver(): void {
    this.gameOverNode = createNode('GameOver', this.node, OVERLAY_SIZE, OVERLAY_SIZE);
    const shade = this.gameOverNode.addComponent(Graphics);
    shade.fillColor = new Color(16, 18, 34, 225);
    shade.rect(-OVERLAY_SIZE / 2, -OVERLAY_SIZE / 2, OVERLAY_SIZE, OVERLAY_SIZE);
    shade.fill();
    // Ouvir o toque aqui também impede que ele chegue ao tabuleiro atrás.
    this.gameOverNode.on(Node.EventType.TOUCH_END, () => undefined);

    this.addLabel(this.gameOverNode, 'Title', 0, 150, 64).string = 'Fim de jogo';
    this.resultLabel = this.addLabel(this.gameOverNode, 'Result', 0, 50, 48);

    const button = createNode('Restart', this.gameOverNode, 360, 100);
    button.setPosition(0, -90);
    const shape = button.addComponent(Graphics);
    shape.fillColor = new Color(77, 157, 224);
    shape.roundRect(-180, -50, 360, 100, 24);
    shape.fill();
    this.addLabel(button, 'Text', 0, 0, 40).string = 'Jogar de novo';
    button.on(Node.EventType.TOUCH_END, this.startGame, this);
  }

  private addLabel(parent: Node, name: string, x: number, y: number, size: number): Label {
    const node = createNode(name, parent, 0, 0);
    node.setPosition(x, y);
    const label = node.addComponent(Label);
    label.string = '';
    label.fontSize = size;
    label.lineHeight = size * 1.2;
    label.color = Color.WHITE;
    return label;
  }

  private updateHud(): void {
    this.scoreLabel.string = `Pontos: ${this.score}`;
    this.movesLabel.string = `Jogadas: ${this.movesLeft}`;
  }

  private drawBoard(): void {
    this.boardNode.destroyAllChildren();
    this.pieces = this.board.map((row) => row.map(() => null));
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) this.addPiece(this.board, { row, col });
    }
  }

  private addPiece(board: Board, cell: Position): Node {
    const kind = board[cell.row][cell.col];
    if (kind === null) throw new Error('Não há peça nesta célula');
    const piece = createPiece(kind, this.boardNode, this.cellSize * 0.76);
    piece.setPosition(this.positionOf(cell));
    this.pieces[cell.row][cell.col] = piece;
    return piece;
  }

  // ---------- Coordenadas ----------

  private pieceAt(cell: Position): Node {
    const piece = this.pieces[cell.row][cell.col];
    if (!piece) throw new Error(`Sem peça em ${cell.row}, ${cell.col}`);
    return piece;
  }

  private isInside(cell: Position): boolean {
    return cell.row >= 0 && cell.row < this.rows && cell.col >= 0 && cell.col < this.cols;
  }

  /** Centro da célula dentro do tabuleiro. No Cocos, o eixo y cresce para cima. */
  private positionOf(cell: Position): Vec3 {
    return new Vec3(
      (cell.col - (this.cols - 1) / 2) * this.cellSize,
      ((this.rows - 1) / 2 - cell.row) * this.cellSize,
      0,
    );
  }

  private cellAt(event: EventTouch): Position | null {
    const touch = event.getUILocation();
    const point = this.boardNode
      .getComponent(UITransform)!
      .convertToNodeSpaceAR(new Vec3(touch.x, touch.y, 0));
    const cell = {
      row: Math.floor(this.rows / 2 - point.y / this.cellSize),
      col: Math.floor(point.x / this.cellSize + this.cols / 2),
    };
    return this.isInside(cell) ? cell : null;
  }
}
