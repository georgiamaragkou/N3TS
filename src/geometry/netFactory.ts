import { buildConeNet, buildCylinderNet } from './curvedBuilder';
import {
  buildCubeNet,
  buildRectPrismNet,
  buildSquarePyramidNet,
  buildTriangularPyramidNet,
} from './polyhedraBuilder';
import { NETS_BY_SOLID } from './solidsCatalog';
import { FoldingNetInstance, NetMeta, SolidId } from './types';

/**
 * Instantiates ONLY the requested net on demand across all 6 solids.
 */
export function createFoldingNet(solidId: SolidId, netIndex: number): FoldingNetInstance {
  const list = NETS_BY_SOLID[solidId];
  const meta: NetMeta = list[netIndex] ?? list[0];

  switch (solidId) {
    case 'cube':
      return buildCubeNet(meta);
    case 'rect_prism':
      return buildRectPrismNet(meta);
    case 'square_pyramid':
      return buildSquarePyramidNet(meta);
    case 'triangular_pyramid':
      return buildTriangularPyramidNet(meta);
    case 'cylinder':
      return buildCylinderNet(meta);
    case 'cone':
      return buildConeNet(meta);
  }
}

/**
 * Draws a crisp lightweight 2D preview of any of the 24 nets onto an HTML5 Canvas
 * for the 4-tile desk tray.
 */
export function drawNetThumbnailCanvas(
  solidId: SolidId,
  netIndex: number,
  options: {
    selected: boolean;
    completed: boolean;
    isValid: boolean;
    label: string;
  }
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = options.selected ? '#EFF6FF' : '#FFFFFF';
  roundRect(ctx, 8, 8, 240, 240, 26);
  ctx.fill();

  ctx.lineWidth = options.selected ? 7 : 3;
  ctx.strokeStyle = options.selected ? '#2563EB' : '#CBD5E1';
  roundRect(ctx, 8, 8, 240, 240, 26);
  ctx.stroke();

  ctx.save();
  ctx.translate(128, 108);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1E293B';

  const drawRect = (x: number, y: number, w: number, h: number, fill: string, star = false) => {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    if (star) drawTinyStar(ctx, x + w / 2, y + h / 2, 7);
  };

  const drawPoly = (pts: [number, number][], fill: string, star = false) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
    if (star) {
      let cx = 0;
      let cy = 0;
      for (const [px, py] of pts) {
        cx += px;
        cy += py;
      }
      drawTinyStar(ctx, cx / pts.length, cy / pts.length, 6.5);
    }
  };

  const drawCircle = (cx: number, cy: number, r: number, fill: string) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
  };

  const P = ['#93C5FD', '#A7F3D0', '#FDE68A', '#FBCFE8', '#DDD6FE', '#FED7AA'];

  if (solidId === 'cube') {
    const s = 28;
    if (netIndex === 0) {
      // Cross
      drawRect(-s / 2, -s / 2 + 12, s, s, P[0], true);
      drawRect(-s / 2, -1.5 * s + 12, s, s, P[1]);
      drawRect(-s / 2, -2.5 * s + 12, s, s, P[2]);
      drawRect(s / 2, -s / 2 + 12, s, s, P[3]);
      drawRect(-s / 2, s / 2 + 12, s, s, P[4]);
      drawRect(-1.5 * s, -s / 2 + 12, s, s, P[5]);
    } else if (netIndex === 1) {
      // Stair
      drawRect(-s / 2, -s / 2 + 10, s, s, P[0], true);
      drawRect(-s / 2, -1.5 * s + 10, s, s, P[1]);
      drawRect(s / 2, -1.5 * s + 10, s, s, P[3]);
      drawRect(s / 2, -2.5 * s + 10, s, s, P[2]);
      drawRect(-1.5 * s, -s / 2 + 10, s, s, P[5]);
      drawRect(-1.5 * s, s / 2 + 10, s, s, P[4]);
    } else if (netIndex === 2) {
      // 2x2 with extra flaps
      drawRect(-s / 2, -s / 2 + 4, s, s, P[0], true);
      drawRect(-s / 2, -1.5 * s + 4, s, s, P[1]);
      drawRect(s / 2, -1.5 * s + 4, s, s, P[2]);
      drawRect(s / 2, -s / 2 + 4, s, s, P[3]);
      drawRect(-s / 2, s / 2 + 4, s, s, P[4]);
      drawRect(-1.5 * s, -s / 2 + 4, s, s, P[5]);
    } else {
      // 5-in-a-row horizontal + 1 north
      const s5 = 26;
      drawRect(-s5 / 2, -s5 / 2 + 10, s5, s5, P[0], true);
      drawRect(-s5 / 2, -1.5 * s5 + 10, s5, s5, P[1]);
      drawRect(s5 / 2, -s5 / 2 + 10, s5, s5, P[3]);
      drawRect(1.5 * s5, -s5 / 2 + 10, s5, s5, P[2]);
      drawRect(-1.5 * s5, -s5 / 2 + 10, s5, s5, P[5]);
      drawRect(-2.5 * s5, -s5 / 2 + 10, s5, s5, P[4]);
    }
  } else if (solidId === 'rect_prism') {
    const W = 48;
    const D = 30;
    const H = 22;
    const oy = 12;
    if (netIndex === 0) {
      drawRect(-W / 2, -D / 2 + oy, W, D, P[1], true);
      drawRect(-W / 2, -D / 2 - H + oy, W, H, P[0]);
      drawRect(-W / 2, -D / 2 - H - D + oy, W, D, P[2]);
      drawRect(W / 2, -D / 2 + oy, H, D, P[3]);
      drawRect(-W / 2, D / 2 + oy, W, H, P[4]);
      drawRect(-W / 2 - H, -D / 2 + oy, H, D, P[5]);
    } else if (netIndex === 1) {
      drawRect(-W / 2, -D / 2 + oy, W, D, P[1], true);
      drawRect(-W / 2, -D / 2 - H + oy, W, H, P[0]);
      drawRect(-W / 2, -D / 2 - H - D + oy, W, D, P[2]);
      drawRect(W / 2, -D / 2 - H - D + oy, H, D, P[3]);
      drawRect(-W / 2, D / 2 + oy, W, H, P[4]);
      drawRect(-W / 2 - H, -D / 2 + oy, H, D, P[5]);
    } else if (netIndex === 2) {
      // Mismatched dimensions
      drawRect(-W / 2, -D / 2 + oy, W, D, P[1], true);
      drawRect(-W / 2, -D / 2 - H + oy, W, H, P[0]);
      drawRect(-W / 2, -D / 2 - H - 17 + oy, W, 17, P[2]);
      drawRect(W / 2, -D / 2 + oy, 34, D, P[3]);
      drawRect(-W / 2, D / 2 + oy, W, H, P[4]);
      drawRect(-W / 2 - 34, -D / 2 + oy, 34, D, P[5]);
    } else {
      // Both end caps on East side
      drawRect(-W / 2 - 8, -D / 2 + oy, W, D, P[1], true);
      drawRect(-W / 2 - 8, -D / 2 - H + oy, W, H, P[0]);
      drawRect(-W / 2 - 8, -D / 2 - H - D + oy, W, D, P[2]);
      drawRect(W / 2 - 8, -D / 2 + oy, H, D, P[3]);
      drawRect(W / 2 - 8, -D / 2 - H - D + oy, H, D, P[5]);
      drawRect(-W / 2 - 8, D / 2 + oy, W, H, P[4]);
    }
  } else if (solidId === 'square_pyramid') {
    const s = 42;
    const h = 40;
    const hs = s / 2;
    if (netIndex === 0) {
      drawRect(-hs, -hs, s, s, P[2], true);
      drawPoly([[-hs, -hs], [0, -hs - h], [hs, -hs]], P[0]);
      drawPoly([[hs, -hs], [hs + h, 0], [hs, hs]], P[1]);
      drawPoly([[hs, hs], [0, hs + h], [-hs, hs]], P[3]);
      drawPoly([[-hs, hs], [-hs - h, 0], [-hs, -hs]], P[4]);
    } else if (netIndex === 1) {
      drawRect(-hs, -hs, s, s, P[2], true);
      drawPoly([[-hs, -hs], [0, -hs - h], [hs, -hs]], P[0]);
      drawPoly([[0, -hs - h], [hs + 34, -hs - 20], [hs, -hs]], P[1]);
      drawPoly([[hs, hs], [0, hs + h], [-hs, hs]], P[3]);
      drawPoly([[-hs, hs], [-hs - h, 0], [-hs, -hs]], P[4]);
    } else if (netIndex === 2) {
      drawRect(-hs, -hs, s, s, P[2], true);
      drawPoly([[-hs, -hs], [0, -hs - h], [hs, -hs]], P[0]);
      drawPoly([[0, -hs - h], [hs + 34, -hs - 20], [hs, -hs]], P[3]);
      drawPoly([[hs, -hs], [hs + h, 0], [hs, hs]], P[1]);
      drawPoly([[-hs, hs], [-hs - h, 0], [-hs, -hs]], P[4]);
    } else {
      // Wrong rectangular base
      const rw = 62;
      const rh = 28;
      drawRect(-rw / 2, -rh / 2, rw, rh, P[2], true);
      drawPoly([[-rw / 2, -rh / 2], [0, -rh / 2 - 38], [rw / 2, -rh / 2]], P[0]);
      drawPoly([[rw / 2, -rh / 2], [rw / 2 + 24, 0], [rw / 2, rh / 2]], P[1]);
      drawPoly([[rw / 2, rh / 2], [0, rh / 2 + 38], [-rw / 2, rh / 2]], P[3]);
      drawPoly([[-rw / 2, rh / 2], [-rw / 2 - 24, 0], [-rw / 2, -rh / 2]], P[4]);
    }
  } else if (solidId === 'triangular_pyramid') {
    const s = 54;
    const h = (s * Math.sqrt(3)) / 2;
    const r = h / 3;
    const pNW: [number, number] = [-s / 2, -r];
    const pNE: [number, number] = [s / 2, -r];
    const pS: [number, number] = [0, 2 * r];

    if (netIndex === 0) {
      drawPoly([pNW, pNE, pS], P[4], true);
      drawPoly([pNW, [0, -r - h], pNE], P[0]);
      drawPoly([pNE, [s, 2 * r], pS], P[1]);
      drawPoly([pS, [-s, 2 * r], pNW], P[2]);
    } else if (netIndex === 1) {
      drawPoly([pNW, pNE, pS], P[4], true);
      drawPoly([pNW, [0, -r - h], pNE], P[0]);
      drawPoly([[0, -r - h], [s, -r - h], pNE], P[1]);
      drawPoly([pS, [-s, 2 * r], pNW], P[2]);
    } else if (netIndex === 2) {
      drawPoly([pNW, pNE, pS], P[4], true);
      drawPoly([pNW, [0, -r - h], pNE], P[0]);
      drawPoly([[0, -r - h], [s, -r - h], pNE], P[3]);
      drawPoly([pNE, [s, 2 * r], pS], P[1]);
    } else {
      ctx.translate(-14, 10);
      drawPoly([pNW, pNE, pS], P[4], true);
      drawPoly([pNW, [0, -r - h], pNE], P[0]);
      drawPoly([[0, -r - h], [s, -r - h], pNE], P[1]);
      drawPoly([[s, -r - h], [s * 1.5, -r], pNE], P[3]);
    }
  } else if (solidId === 'cylinder') {
    const W = netIndex === 3 ? 86 : 132;
    const H = 46;
    const r = 20;
    drawRect(-W / 2, -H / 2, W, H, P[3], true);
    if (netIndex === 0) {
      drawCircle(0, -H / 2 - r, r, P[1]);
      drawCircle(0, H / 2 + r, r, P[2]);
    } else if (netIndex === 1) {
      drawCircle(-34, -H / 2 - r, r, P[1]);
      drawCircle(34, H / 2 + r, r, P[2]);
    } else if (netIndex === 2) {
      drawCircle(-28, -H / 2 - r, r, P[1]);
      drawCircle(28, -H / 2 - r, r, P[2]);
    } else {
      drawCircle(0, -H / 2 - r, r, P[1]);
      drawCircle(0, H / 2 + r, r, P[2]);
    }
  } else {
    // Cone
    const R = 22;
    const L = 66;
    const apexY = -44;
    const halfAngle = netIndex === 3 ? 0.65 : 1.12;
    ctx.beginPath();
    ctx.moveTo(0, apexY);
    ctx.arc(0, apexY, L, Math.PI / 2 - halfAngle, Math.PI / 2 + halfAngle);
    ctx.closePath();
    ctx.fillStyle = P[5];
    ctx.fill();
    ctx.stroke();
    drawTinyStar(ctx, 0, apexY + L * 0.52, 6.5);

    if (netIndex === 0 || netIndex === 3) {
      drawCircle(0, apexY + L + R, R, P[0]);
    } else if (netIndex === 1) {
      const a = Math.PI / 2 - 0.55;
      drawCircle(Math.cos(a) * (L + R), apexY + Math.sin(a) * (L + R), R, P[0]);
    } else {
      // Base attached to straight right slant edge
      const a = Math.PI / 2 - halfAngle;
      const mx = Math.cos(a) * (L * 0.55);
      const my = apexY + Math.sin(a) * (L * 0.55);
      const nx = Math.sin(a);
      const ny = -Math.cos(a);
      drawCircle(mx + nx * R, my + ny * R, R, P[0]);
    }
  }

  ctx.restore();

  ctx.fillStyle = options.selected ? '#1D4ED8' : '#1E293B';
  ctx.font = '700 22px Rubik, Manrope, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(options.label, 128, 222);

  if (options.completed) {
    ctx.beginPath();
    ctx.arc(216, 40, 18, 0, Math.PI * 2);
    ctx.fillStyle = options.isValid ? '#10B981' : '#F59E0B';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 22px Rubik, sans-serif';
    ctx.fillText(options.isValid ? '✓' : '✕', 216, 41);
  }

  return canvas;
}

function drawTinyStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, outerR: number) {
  const innerR = outerR * 0.45;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#F59E0B';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#92400E';
  ctx.stroke();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
