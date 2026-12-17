import * as THREE from 'three';

export interface ClassroomEnvironment {
  vrGroup: THREE.Group;
  arMatGroup: THREE.Group;
  contactShadow: THREE.Mesh;
  setARMode: (isAR: boolean) => void;
  dispose: () => void;
}

/** Lightweight 256px craft-mat grid texture */
function createCraftMatTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#F8FBFF';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 1;
  for (let i = 32; i < 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 248);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Lightweight 128px radial contact shadow (no real-time shadow maps) */
function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.22)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.08)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Ultra-lightweight classroom desk using basic Lambert/unlit materials (zero shadows, low-poly).
 * Top surface is anchored at y = 0.
 */
export function createClassroomEnvironment(): ClassroomEnvironment {
  const disposables: Array<{ dispose: () => void }> = [];
  const vrGroup = new THREE.Group();

  // Simple low-poly wooden classroom desk (Lambert material, no shadows)
  const deskW = 1.06;
  const deskD = 0.68;
  const deskThick = 0.032;

  const topGeo = new THREE.BoxGeometry(deskW, deskThick, deskD);
  const topMat = new THREE.MeshLambertMaterial({ color: 0xe6d2b3 });
  disposables.push(topGeo, topMat);
  const deskTop = new THREE.Mesh(topGeo, topMat);
  deskTop.position.set(0, -deskThick / 2, 0.04);
  vrGroup.add(deskTop);

  const legH = 0.71;
  const legGeo = new THREE.CylinderGeometry(0.017, 0.015, legH, 8);
  const legMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
  disposables.push(legGeo, legMat);
  const legOffsets: [number, number][] = [
    [-deskW / 2 + 0.08, -deskD / 2 + 0.12],
    [deskW / 2 - 0.08, -deskD / 2 + 0.12],
    [-deskW / 2 + 0.08, deskD / 2 - 0.04],
    [deskW / 2 - 0.08, deskD / 2 - 0.04],
  ];
  for (const [lx, lz] of legOffsets) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(lx, -deskThick - legH / 2, lz);
    vrGroup.add(leg);
  }

  // Clean unlit craft mat on desk
  const matTex = createCraftMatTexture();
  disposables.push(matTex);
  const matGeo = new THREE.PlaneGeometry(0.64, 0.40);
  matGeo.rotateX(-Math.PI / 2);
  const matMat = new THREE.MeshBasicMaterial({
    map: matTex,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposables.push(matGeo, matMat);
  const craftMat = new THREE.Mesh(matGeo, matMat);
  craftMat.position.set(0, 0.0005, -0.02);
  vrGroup.add(craftMat);

  // Simple unlit classroom floor plane
  const floorGeo = new THREE.PlaneGeometry(8, 8);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshBasicMaterial({ color: 0xe2eaf2 });
  disposables.push(floorGeo, floorMat);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -0.74;
  vrGroup.add(floor);

  // Translucent AR Passthrough placement outline
  const arMatGroup = new THREE.Group();
  arMatGroup.visible = false;
  const arOutlinePts = [
    new THREE.Vector3(-0.32, 0.001, -0.22),
    new THREE.Vector3(0.32, 0.001, -0.22),
    new THREE.Vector3(0.32, 0.001, 0.18),
    new THREE.Vector3(-0.32, 0.001, 0.18),
  ];
  const arLineGeo = new THREE.BufferGeometry().setFromPoints(arOutlinePts);
  const arLineMat = new THREE.LineBasicMaterial({
    color: 0x3b82f6,
    transparent: true,
    opacity: 0.65,
  });
  disposables.push(arLineGeo, arLineMat);
  arMatGroup.add(new THREE.LineLoop(arLineGeo, arLineMat));

  // Lightweight contact shadow disc
  const shadowTex = createContactShadowTexture();
  disposables.push(shadowTex);
  const shadowGeo = new THREE.PlaneGeometry(0.42, 0.42);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.85,
  });
  disposables.push(shadowGeo, shadowMat);
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.set(0, 0.0011, -0.01);

  const setARMode = (isAR: boolean) => {
    vrGroup.visible = !isAR;
    arMatGroup.visible = isAR;
  };

  const dispose = () => {
    for (let i = 0; i < disposables.length; i++) {
      disposables[i].dispose();
    }
  };

  return { vrGroup, arMatGroup, contactShadow, setARMode, dispose };
}
