import * as THREE from 'three';
import { SolidId, SolidMeta } from '../geometry/types';

export interface SpatialInteractive {
  hitMesh: THREE.Mesh;
  group: THREE.Group;
  onClick?: () => void;
  onSliderDrag?: (localXNormalized: number) => void;
  isSlider?: boolean;
  setHovered: (hovered: boolean) => void;
  dispose: () => void;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapGreekText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface SpatialButtonOptions {
  label: string;
  width: number;
  height: number;
  bgColor?: string;
  hoverBgColor?: string;
  textColor?: string;
  borderColor?: string;
  fontSizePx?: number;
  onClick: () => void;
  maxAnisotropy?: number;
}

/**
 * Lightweight 3D Spatial Button with crisp medium-res Greek CanvasTexture.
 */
export class SpatialButton implements SpatialInteractive {
  public readonly group = new THREE.Group();
  public readonly hitMesh: THREE.Mesh;
  public onClick: () => void;

  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private mat: THREE.MeshBasicMaterial;
  private geo: THREE.PlaneGeometry;
  private opts: Required<Omit<SpatialButtonOptions, 'onClick'>>;
  private hovered = false;
  private baseZ = 0;

  constructor(options: SpatialButtonOptions) {
    this.onClick = options.onClick;
    this.opts = {
      label: options.label,
      width: options.width,
      height: options.height,
      bgColor: options.bgColor ?? '#FFFFFF',
      hoverBgColor: options.hoverBgColor ?? '#EFF6FF',
      textColor: options.textColor ?? '#0F172A',
      borderColor: options.borderColor ?? '#CBD5E1',
      fontSizePx: options.fontSizePx ?? 22,
      maxAnisotropy: options.maxAnisotropy ?? 2,
    };

    const pxPerM = 1200;
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.max(128, Math.round(this.opts.width * pxPerM));
    this.canvas.height = Math.max(52, Math.round(this.opts.height * pxPerM));
    this.ctx = this.canvas.getContext('2d')!;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = this.opts.maxAnisotropy;

    this.geo = new THREE.PlaneGeometry(this.opts.width, this.opts.height);
    this.mat = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      side: THREE.DoubleSide,
    });
    this.hitMesh = new THREE.Mesh(this.geo, this.mat);
    this.hitMesh.userData.spatialInteractive = this;
    this.group.add(this.hitMesh);

    this.redraw();
  }

  setBasePosition(x: number, y: number, z: number) {
    this.group.position.set(x, y, z);
    this.baseZ = z;
  }

  updateStyle(partial: Partial<Omit<SpatialButtonOptions, 'width' | 'height' | 'onClick'>>) {
    Object.assign(this.opts, partial);
    this.redraw();
  }

  setHovered(hovered: boolean) {
    if (this.hovered === hovered) return;
    this.hovered = hovered;
    this.group.position.z = this.baseZ + (hovered ? 0.008 : 0);
    this.redraw();
  }

  redraw() {
    const { width, height } = this.canvas;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, width, height);

    const pad = 4;
    const rad = Math.min(18, height * 0.28);

    ctx.fillStyle = this.hovered ? this.opts.hoverBgColor : this.opts.bgColor;
    drawRoundedRect(ctx, pad, pad, width - pad * 2, height - pad * 2, rad);
    ctx.fill();

    ctx.lineWidth = this.hovered ? 4.5 : 2.5;
    ctx.strokeStyle = this.hovered ? '#2563EB' : this.opts.borderColor;
    drawRoundedRect(ctx, pad, pad, width - pad * 2, height - pad * 2, rad);
    ctx.stroke();

    ctx.fillStyle = this.opts.textColor;
    ctx.font = `700 ${this.opts.fontSizePx}px Rubik, Manrope, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = wrapGreekText(ctx, this.opts.label, width - 22);
    const lineH = this.opts.fontSizePx * 1.15;
    const startY = height / 2 - ((lines.length - 1) * lineH) / 2;
    lines.forEach((line, i) => {
      ctx.fillText(line, width / 2, startY + i * lineH);
    });

    this.texture.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.texture.dispose();
  }
}

/**
 * Lightweight Floating 3D Spatial Banner (768px width).
 */
export class SpatialBanner {
  public readonly group = new THREE.Group();
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private geo: THREE.PlaneGeometry;
  private mat: THREE.MeshBasicMaterial;

  constructor(width: number, height: number, maxAnisotropy = 2) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 768;
    this.canvas.height = Math.round((768 * height) / width);
    this.ctx = this.canvas.getContext('2d')!;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = maxAnisotropy;

    this.geo = new THREE.PlaneGeometry(width, height);
    this.mat = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      side: THREE.DoubleSide,
    });
    this.group.add(new THREE.Mesh(this.geo, this.mat));
  }

  setContent(options: {
    kicker: string;
    title: string;
    subtitle: string;
    tone: 'neutral' | 'success' | 'warning';
  }) {
    const { width, height } = this.canvas;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, width, height);

    const palette =
      options.tone === 'success'
        ? { bg: '#ECFDF5', border: '#10B981', kicker: '#047857', title: '#064E3B', sub: '#065F46' }
        : options.tone === 'warning'
        ? { bg: '#FEF2F2', border: '#EF4444', kicker: '#B91C1C', title: '#7F1D1D', sub: '#991B1B' }
        : { bg: '#FFFFFF', border: '#CBD5E1', kicker: '#2563EB', title: '#0F172A', sub: '#475569' };

    drawRoundedRect(ctx, 6, 6, width - 12, height - 12, 22);
    ctx.fillStyle = palette.bg;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = palette.border;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = palette.kicker;
    ctx.font = '700 20px Manrope, sans-serif';
    ctx.fillText(options.kicker, width / 2, height * 0.21);

    ctx.fillStyle = palette.title;
    ctx.font = '700 29px Rubik, Manrope, sans-serif';
    ctx.fillText(options.title, width / 2, height * 0.49);

    ctx.fillStyle = palette.sub;
    ctx.font = '600 19px Manrope, sans-serif';
    const subLines = wrapGreekText(ctx, options.subtitle, width - 56);
    const startY = height * 0.77 - ((subLines.length - 1) * 22) / 2;
    subLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, startY + idx * 22);
    });

    this.texture.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.texture.dispose();
  }
}

/**
 * Interactive 3D Spatial Slider for «Δίπλωσε μόνος σου» (0% – 100%).
 * Throttles canvas redraws (>= 2% delta or 0%/100%) to minimize GPU texture uploads.
 */
export class SpatialSlider implements SpatialInteractive {
  public readonly group = new THREE.Group();
  public readonly hitMesh: THREE.Mesh;
  public readonly isSlider = true;
  public onSliderDrag: (t: number) => void;

  private width: number;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private geo: THREE.PlaneGeometry;
  private mat: THREE.MeshBasicMaterial;
  private value = 0;
  private lastDrawnPct = -1;
  private hovered = false;

  constructor(width: number, height: number, onChange: (t: number) => void, maxAnisotropy = 2) {
    this.width = width;
    this.onSliderDrag = onChange;

    this.canvas = document.createElement('canvas');
    this.canvas.width = 384;
    this.canvas.height = Math.round((384 * height) / width);
    this.ctx = this.canvas.getContext('2d')!;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = maxAnisotropy;

    this.geo = new THREE.PlaneGeometry(width, height);
    this.mat = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      side: THREE.DoubleSide,
    });
    this.hitMesh = new THREE.Mesh(this.geo, this.mat);
    this.hitMesh.userData.spatialInteractive = this;
    this.group.add(this.hitMesh);

    this.redraw();
  }

  setValue(t: number, force = false) {
    const clamped = THREE.MathUtils.clamp(t, 0, 1);
    const pct = Math.round(clamped * 100);
    if (!force && pct !== 0 && pct !== 100 && Math.abs(pct - this.lastDrawnPct) < 2) {
      return;
    }
    this.value = clamped;
    this.lastDrawnPct = pct;
    this.redraw();
  }

  setHovered(hovered: boolean) {
    if (this.hovered === hovered) return;
    this.hovered = hovered;
    this.redraw();
  }

  getWidth(): number {
    return this.width;
  }

  redraw() {
    const { width, height } = this.canvas;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, width, height);

    drawRoundedRect(ctx, 4, 4, width - 8, height - 8, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = this.hovered ? 4 : 2.5;
    ctx.strokeStyle = this.hovered ? '#2563EB' : '#CBD5E1';
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 18px Rubik, Manrope, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Δίπλωσε μόνος σου', 18, height * 0.30);

    ctx.fillStyle = '#2563EB';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(this.value * 100)}%`, width - 18, height * 0.30);

    const padX = 24;
    const trackW = width - padX * 2;
    const trackY = height * 0.68;
    const trackH = 12;

    drawRoundedRect(ctx, padX, trackY - trackH / 2, trackW, trackH, 6);
    ctx.fillStyle = '#E2E8F0';
    ctx.fill();

    const fillW = Math.max(10, trackW * this.value);
    drawRoundedRect(ctx, padX, trackY - trackH / 2, fillW, trackH, 6);
    ctx.fillStyle = '#2563EB';
    ctx.fill();

    const knobX = padX + trackW * this.value;
    ctx.beginPath();
    ctx.arc(knobX, trackY, this.hovered ? 15 : 13, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#2563EB';
    ctx.stroke();

    this.texture.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.texture.dispose();
  }
}

/** Creates a fast low-poly Lambert miniature 3D solid for each of the 6 Main Menu cards */
function createMiniatureSolidMesh(
  solidId: SolidId,
  colorHex: string
): {
  group: THREE.Group;
  disposables: Array<{ dispose: () => void }>;
} {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  let geo: THREE.BufferGeometry;
  let edgeThreshold = 15;

  switch (solidId) {
    case 'cube':
      geo = new THREE.BoxGeometry(0.056, 0.056, 0.056);
      break;
    case 'rect_prism':
      geo = new THREE.BoxGeometry(0.074, 0.044, 0.05);
      break;
    case 'square_pyramid':
      geo = new THREE.ConeGeometry(0.048, 0.066, 4);
      geo.rotateY(Math.PI / 4);
      break;
    case 'triangular_pyramid':
      geo = new THREE.TetrahedronGeometry(0.046);
      break;
    case 'cylinder':
      geo = new THREE.CylinderGeometry(0.032, 0.032, 0.064, 14);
      edgeThreshold = 30;
      break;
    case 'cone':
      geo = new THREE.ConeGeometry(0.038, 0.07, 14);
      edgeThreshold = 30;
      break;
  }

  const mat = new THREE.MeshLambertMaterial({ color: colorHex });
  const edgesGeo = new THREE.EdgesGeometry(geo, edgeThreshold);
  const edgesMat = new THREE.LineBasicMaterial({ color: 0x1e293b });
  disposables.push(geo, mat, edgesGeo, edgesMat);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.add(new THREE.LineSegments(edgesGeo, edgesMat));
  group.add(mesh);
  group.rotation.x = 0.28;

  return { group, disposables };
}

/**
 * 3D Main Menu card for all 6 solids with a lightweight spinning Lambert 3D solid preview.
 * Rotation is paused by SceneController whenever screen !== 'menu'.
 */
export class SpatialSolidMenuCard implements SpatialInteractive {
  public readonly group = new THREE.Group();
  public readonly hitMesh: THREE.Mesh;
  public readonly previewRoot: THREE.Group;
  public onClick: () => void;

  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private geo: THREE.PlaneGeometry;
  private mat: THREE.MeshBasicMaterial;
  private previewDisposables: Array<{ dispose: () => void }>;
  private solid: SolidMeta;
  private completedCount = 0;
  private hovered = false;
  private basePos = new THREE.Vector3();

  constructor(solid: SolidMeta, completedCount: number, onClick: () => void, maxAnisotropy = 2) {
    this.solid = solid;
    this.completedCount = completedCount;
    this.onClick = onClick;

    const w = 0.255;
    const h = 0.185;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 360;
    this.canvas.height = Math.round((360 * h) / w);
    this.ctx = this.canvas.getContext('2d')!;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = maxAnisotropy;

    this.geo = new THREE.PlaneGeometry(w, h);
    this.mat = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      side: THREE.DoubleSide,
    });
    this.hitMesh = new THREE.Mesh(this.geo, this.mat);
    this.hitMesh.userData.spatialInteractive = this;
    this.group.add(this.hitMesh);

    // Lightweight Lambert 3D preview centered in upper half of card
    const mini = createMiniatureSolidMesh(solid.id, solid.pastelColor);
    this.previewRoot = mini.group;
    this.previewDisposables = mini.disposables;
    this.previewRoot.position.set(0, 0.032, 0.038);
    this.group.add(this.previewRoot);

    this.redraw();
  }

  setBasePosition(x: number, y: number, z: number) {
    this.basePos.set(x, y, z);
    this.group.position.copy(this.basePos);
  }

  setCompletedCount(count: number) {
    if (this.completedCount === count) return;
    this.completedCount = count;
    this.redraw();
  }

  setHovered(hovered: boolean) {
    if (this.hovered === hovered) return;
    this.hovered = hovered;
    this.group.position.z = this.basePos.z + (hovered ? 0.014 : 0);
    this.redraw();
  }

  tickPreview(dt: number) {
    this.previewRoot.rotation.y += dt * (this.hovered ? 1.45 : 0.65);
  }

  redraw() {
    const { width, height } = this.canvas;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, width, height);

    drawRoundedRect(ctx, 5, 5, width - 10, height - 10, 22);
    ctx.fillStyle = this.hovered ? '#F8FAFC' : '#FFFFFF';
    ctx.fill();

    ctx.lineWidth = this.hovered ? 5.5 : 2.8;
    ctx.strokeStyle = this.hovered ? this.solid.accentColor : '#CBD5E1';
    ctx.stroke();

    // Soft pastel backdrop disc behind the 3D miniature solid
    ctx.beginPath();
    ctx.arc(width / 2, height * 0.32, 46, 0, Math.PI * 2);
    ctx.fillStyle = this.solid.pastelColor + '44';
    ctx.fill();

    // Greek solid name
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 20px Rubik, Manrope, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = wrapGreekText(ctx, this.solid.name, width - 28);
    const lineH = 23;
    const baseY = lines.length > 1 ? height * 0.68 : height * 0.72;
    lines.forEach((line, i) => {
      ctx.fillText(line, width / 2, baseY + i * lineH);
    });

    // Clean completion count (4 nets per solid)
    ctx.fillStyle = this.completedCount === 4 ? '#059669' : '#64748B';
    ctx.font = '700 16px Manrope, sans-serif';
    ctx.fillText(
      this.completedCount === 4
        ? '✓ Ολοκληρώθηκε (4/4)'
        : `${this.completedCount} / 4 αναπτύγματα`,
      width / 2,
      height * 0.90
    );

    this.texture.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.texture.dispose();
    for (let i = 0; i < this.previewDisposables.length; i++) {
      this.previewDisposables[i].dispose();
    }
  }
}
