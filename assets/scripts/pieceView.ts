import { Color, Graphics, Layers, Node, UITransform } from 'cc';

// Cada tipo tem cor e forma próprias, para quem não distingue bem as cores.
const COLORS = ['#F25F5C', '#4D9DE0', '#FFC145', '#5DD39E', '#B084EB', '#FF8C42'];

export const MAX_KINDS = COLORS.length;

/** Cria um nó já na camada da interface; sem isso, a câmera 2D não o desenha. */
export function createNode(name: string, parent: Node, width: number, height: number): Node {
  const node = new Node(name);
  node.layer = Layers.Enum.UI_2D;
  node.addComponent(UITransform).setContentSize(width, height);
  parent.addChild(node);
  return node;
}

/** Desenha uma peça que cabe em um quadrado de lado `size`. */
export function createPiece(kind: number, parent: Node, size: number): Node {
  const node = createNode(`Piece${kind}`, parent, size, size);
  const graphics = node.addComponent(Graphics);
  const radius = size / 2;
  graphics.fillColor = new Color().fromHEX(COLORS[kind]);

  switch (kind) {
    case 0:
      graphics.circle(0, 0, radius * 0.9);
      break;
    case 1:
      graphics.roundRect(-radius * 0.8, -radius * 0.8, radius * 1.6, radius * 1.6, radius * 0.25);
      break;
    case 2:
      polygon(graphics, 3, radius, radius);
      break;
    case 3:
      polygon(graphics, 4, radius, radius);
      break;
    case 4:
      polygon(graphics, 6, radius * 0.95, radius * 0.95);
      break;
    default:
      polygon(graphics, 10, radius, radius * 0.5);
  }
  graphics.fill();
  return node;
}

/** Polígono centrado; raios diferentes nos vértices pares e ímpares formam uma estrela. */
function polygon(graphics: Graphics, points: number, evenRadius: number, oddRadius: number): void {
  for (let i = 0; i < points; i++) {
    const angle = Math.PI / 2 + (i * 2 * Math.PI) / points;
    const radius = i % 2 === 0 ? evenRadius : oddRadius;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) graphics.moveTo(x, y);
    else graphics.lineTo(x, y);
  }
  graphics.close();
}
