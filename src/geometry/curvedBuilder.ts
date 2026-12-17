import * as THREE from 'three';
import { PASTEL_FACE_COLORS } from './solidsCatalog';
import { FoldingNetInstance, NetMeta } from './types';

// Lightweight 16 radial/arc segments for smooth 60fps on desktop & Quest 3
const SEGMENTS = 16;
const BORDER_COLOR = 0x1e293b;
const OVERLAP_COLOR = 0xef4444;
const DASH_COLOR = 0xdc2626;
const STAR_COLOR = 0xf59e0b;

// Reusable math objects (zero per-frame allocations)
const _vecTr = new THREE.Vector3();
const _vecTa = new THREE.Vector3();
const _vecNin = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();

function createStarMesh(outerRadius: number): {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.MeshBasicMaterial;
} {
  const shape = new THREE.Shape();
  const points = 5;
  const innerRadius = outerRadius * 0.44;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = (i * Math.PI) / points + Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: STAR_COLOR,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.0018;
  return { mesh, geo, mat };
}

function createCircleDisc(
  radius: number,
  colorHex: number,
  isOverlap: boolean,
  sharedBorderMat: THREE.LineBasicMaterial,
  disposables: Array<{ dispose: () => void }>,
  overlapTargets: Array<{ mat: THREE.MeshLambertMaterial; baseColor: number }>
): THREE.Group {
  const group = new THREE.Group();
  const geo = new THREE.CircleGeometry(radius, SEGMENTS);
  geo.rotateX(-Math.PI / 2);
  disposables.push(geo);

  const mat = new THREE.MeshLambertMaterial({
    color: colorHex,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  disposables.push(mat);

  if (isOverlap) {
    overlapTargets.push({ mat, baseColor: colorHex });
  }

  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.isNetFace = true;
  group.add(mesh);

  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const a = (i / SEGMENTS) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0.0008, Math.sin(a) * radius));
  }
  const bGeo = new THREE.BufferGeometry().setFromPoints(pts);
  disposables.push(bGeo);
  group.add(new THREE.LineLoop(bGeo, sharedBorderMat));

  return group;
}

interface CylinderCapConfig {
  u: number;
  side: -1 | 1;
  colorHex: number;
  isOverlap?: boolean;
}

/**
 * 5. CYLINDER («Κύλινδρος») — 16 radial segments, 2 VALID + 2 INVALID nets:
 * - index 0 (VALID): Bases centered on opposite sides
 * - index 1 (VALID): Bases offset on opposite sides
 * - index 2 (INVALID): Both circles on the same side (overlap + open opposite end)
 * - index 3 (INVALID): Lateral rectangle too short (mismatched circumference leaves big vertical gap)
 */
export function buildCylinderNet(meta: NetMeta): FoldingNetInstance {
  const R = 0.058;
  const H = 0.14;
  const C = PASTEL_FACE_COLORS;
  const isShortWrap = meta.index === 3;
  const wrapFraction = isShortWrap ? 0.65 : 1.0;

  let caps: CylinderCapConfig[];
  if (meta.index === 0) {
    caps = [
      { u: 0, side: -1, colorHex: C[1] },
      { u: 0, side: 1, colorHex: C[2] },
    ];
  } else if (meta.index === 1) {
    caps = [
      { u: -0.28, side: -1, colorHex: C[1] },
      { u: 0.26, side: 1, colorHex: C[2] },
    ];
  } else if (meta.index === 2) {
    caps = [
      { u: -0.22, side: -1, colorHex: C[1], isOverlap: true },
      { u: 0.22, side: -1, colorHex: C[2], isOverlap: true },
    ];
  } else {
    caps = [
      { u: 0, side: -1, colorHex: C[1] },
      { u: 0, side: 1, colorHex: C[2] },
    ];
  }

  const root = new THREE.Group();
  root.position.set(0, 0.002, 0);

  const disposables: Array<{ dispose: () => void }> = [];
  const overlapTargets: Array<{ mat: THREE.MeshLambertMaterial; baseColor: number }> = [];

  const sharedBorderMat = new THREE.LineBasicMaterial({ color: BORDER_COLOR });
  disposables.push(sharedBorderMat);

  const W = 2 * Math.PI * R * wrapFraction;
  const phiMax = 2 * Math.PI * wrapFraction;
  const colCount = SEGMENTS + 1;
  const vertCount = colCount * 2;
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  const latGeo = new THREE.BufferGeometry();
  latGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  latGeo.setIndex(indices);
  disposables.push(latGeo);

  const latMat = new THREE.MeshLambertMaterial({
    color: C[3],
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  disposables.push(latMat);

  if (isShortWrap) {
    overlapTargets.push({ mat: latMat, baseColor: C[3] });
  }

  const latMesh = new THREE.Mesh(latGeo, latMat);
  latMesh.userData.isNetFace = true;
  root.add(latMesh);

  // Perimeter border line around lateral sheet
  const borderPointCount = colCount * 2 + 1;
  const borderPositions = new Float32Array(borderPointCount * 3);
  const borderGeo = new THREE.BufferGeometry();
  borderGeo.setAttribute('position', new THREE.BufferAttribute(borderPositions, 3));
  disposables.push(borderGeo);
  root.add(new THREE.Line(borderGeo, sharedBorderMat));

  // Fixed anchor star on center spine
  const star = createStarMesh(0.019);
  disposables.push(star.geo, star.mat);
  root.add(star.mesh);

  const capHandles: Array<{
    cfg: CylinderCapConfig;
    anchor: THREE.Group;
    flap: THREE.Group;
  }> = [];

  for (const cfg of caps) {
    const anchor = new THREE.Group();
    root.add(anchor);

    const flap = new THREE.Group();
    anchor.add(flap);

    const disc = createCircleDisc(
      R,
      cfg.colorHex,
      Boolean(cfg.isOverlap),
      sharedBorderMat,
      disposables,
      overlapTargets
    );
    disc.position.set(0, 0, cfg.side * R);
    flap.add(disc);

    capHandles.push({ cfg, anchor, flap });
  }

  // Diagnostics for invalid nets
  const diagnosticsGroup = new THREE.Group();
  diagnosticsGroup.visible = false;
  root.add(diagnosticsGroup);

  if (!meta.isValid) {
    const dashMat = new THREE.LineDashedMaterial({
      color: DASH_COLOR,
      dashSize: 0.014,
      gapSize: 0.009,
    });
    disposables.push(dashMat);

    if (meta.index === 2) {
      // Open South circular end
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= SEGMENTS; i++) {
        const a = (i / SEGMENTS) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.sin(a) * R, R * (1 - Math.cos(a)), H / 2 + 0.002));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      disposables.push(geo);
      const line = new THREE.Line(geo, dashMat);
      line.computeLineDistances();
      diagnosticsGroup.add(line);
    } else if (meta.index === 3) {
      // Open longitudinal gap on top of cylinder where short rectangle fails to meet
      const startAlpha = phiMax * 0.5;
      const endAlpha = 2 * Math.PI - phiMax * 0.5;
      const arcSteps = 8;
      const gapPts: THREE.Vector3[] = [];
      for (let i = 0; i <= arcSteps; i++) {
        const a = THREE.MathUtils.lerp(startAlpha, endAlpha, i / arcSteps);
        gapPts.push(new THREE.Vector3(Math.sin(a) * R, R * (1 - Math.cos(a)) + 0.002, -H / 2));
      }
      for (let i = arcSteps; i >= 0; i--) {
        const a = THREE.MathUtils.lerp(startAlpha, endAlpha, i / arcSteps);
        gapPts.push(new THREE.Vector3(Math.sin(a) * R, R * (1 - Math.cos(a)) + 0.002, H / 2));
      }
      gapPts.push(gapPts[0].clone());
      const geo = new THREE.BufferGeometry().setFromPoints(gapPts);
      disposables.push(geo);
      const line = new THREE.Line(geo, dashMat);
      line.computeLineDistances();
      diagnosticsGroup.add(line);
    }
  }

  const evalCurve = (u: number, t: number): { x: number; y: number; alpha: number } => {
    const phi = phiMax * t;
    if (phi < 1e-4) {
      return { x: u * W, y: 0, alpha: 0 };
    }
    const r = W / phi;
    const alpha = u * phi;
    return {
      x: r * Math.sin(alpha),
      y: r * (1 - Math.cos(alpha)),
      alpha,
    };
  };

  const setFold = (t: number) => {
    const clamped = THREE.MathUtils.clamp(t, 0, 1);
    const posAttr = latGeo.attributes.position as THREE.BufferAttribute;
    const bPosAttr = borderGeo.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i <= SEGMENTS; i++) {
      const u = i / SEGMENTS - 0.5;
      const { x, y } = evalCurve(u, clamped);
      posAttr.setXYZ(i * 2, x, y, -H / 2);
      posAttr.setXYZ(i * 2 + 1, x, y, H / 2);

      bPosAttr.setXYZ(i, x, y + 0.0008, -H / 2);
      bPosAttr.setXYZ(colCount + (SEGMENTS - i), x, y + 0.0008, H / 2);
    }
    bPosAttr.setXYZ(
      borderPointCount - 1,
      bPosAttr.getX(0),
      bPosAttr.getY(0),
      bPosAttr.getZ(0)
    );

    posAttr.needsUpdate = true;
    bPosAttr.needsUpdate = true;
    latGeo.computeVertexNormals();

    for (let i = 0; i < capHandles.length; i++) {
      const { cfg, anchor, flap } = capHandles[i];
      const { x, y, alpha } = evalCurve(cfg.u, clamped);
      anchor.position.set(x, y, cfg.side * (H / 2));
      anchor.rotation.z = alpha;
      flap.rotation.x = -cfg.side * (Math.PI / 2) * clamped;
    }
  };

  const setShowDiagnostics = (show: boolean) => {
    diagnosticsGroup.visible = show && !meta.isValid;
    for (let i = 0; i < overlapTargets.length; i++) {
      const item = overlapTargets[i];
      if (show && !meta.isValid) {
        item.mat.color.setHex(OVERLAP_COLOR);
        item.mat.emissive.setHex(0x991b1b);
        item.mat.emissiveIntensity = 0.22;
        item.mat.transparent = true;
        item.mat.opacity = 0.65;
      } else {
        item.mat.color.setHex(item.baseColor);
        item.mat.emissive.setHex(0x000000);
        item.mat.emissiveIntensity = 0;
        item.mat.transparent = false;
        item.mat.opacity = 1;
      }
      item.mat.needsUpdate = true;
    }
  };

  setFold(0);

  const dispose = () => {
    for (let i = 0; i < disposables.length; i++) {
      disposables[i].dispose();
    }
  };

  return { meta, root, setFold, setShowDiagnostics, dispose };
}

/**
 * 6. CONE («Κώνος») — 16 arc segments, 2 VALID + 2 INVALID nets:
 * - index 0 (VALID): Sector + circular base centered on curved arc
 * - index 1 (VALID): Sector + circular base offset along curved arc
 * - index 2 (INVALID): Circular base attached to straight slant edge (cannot close bottom)
 * - index 3 (INVALID): Sector angle too small (leaves wide open wedge along side)
 */
export function buildConeNet(meta: NetMeta): FoldingNetInstance {
  const R = 0.064;
  const L = 0.16;
  const C = PASTEL_FACE_COLORS;

  const thetaFull = (2 * Math.PI * R) / L; // exact closed sector angle (~2.51 rad)
  const isSmallSector = meta.index === 3;
  const isStraightEdgeBase = meta.index === 2;
  const sectorRatio = isSmallSector ? 0.60 : 1.0;
  const thetaSector = thetaFull * sectorRatio;
  const phiTarget = 2 * Math.PI * sectorRatio;
  const betaEnd = Math.asin(R / L);

  const root = new THREE.Group();
  // Shift apex back so net sits nicely centered on the craft mat
  root.position.set(0, 0.002, -L * 0.42);

  const disposables: Array<{ dispose: () => void }> = [];
  const overlapTargets: Array<{ mat: THREE.MeshLambertMaterial; baseColor: number }> = [];

  const sharedBorderMat = new THREE.LineBasicMaterial({ color: BORDER_COLOR });
  disposables.push(sharedBorderMat);

  // Lateral sector mesh: vertex 0 is apex, vertices 1..(SEGMENTS+1) are rim points
  const vertCount = SEGMENTS + 2;
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];
  for (let i = 0; i < SEGMENTS; i++) {
    indices.push(0, i + 1, i + 2);
  }

  const latGeo = new THREE.BufferGeometry();
  latGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  latGeo.setIndex(indices);
  disposables.push(latGeo);

  const latMat = new THREE.MeshLambertMaterial({
    color: C[5],
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  disposables.push(latMat);

  if (isSmallSector) {
    overlapTargets.push({ mat: latMat, baseColor: C[5] });
  }

  const latMesh = new THREE.Mesh(latGeo, latMat);
  latMesh.userData.isNetFace = true;
  root.add(latMesh);

  // Perimeter border line: apex -> rim[0]..rim[SEGMENTS] -> apex
  const borderCount = SEGMENTS + 3;
  const borderPositions = new Float32Array(borderCount * 3);
  const borderGeo = new THREE.BufferGeometry();
  borderGeo.setAttribute('position', new THREE.BufferAttribute(borderPositions, 3));
  disposables.push(borderGeo);
  root.add(new THREE.Line(borderGeo, sharedBorderMat));

  // Fixed anchor star on center generatrix
  const star = createStarMesh(0.018);
  star.mesh.position.set(0, 0.0018, L * 0.56);
  disposables.push(star.geo, star.mat);
  root.add(star.mesh);

  // Circular base group
  const baseAnchor = new THREE.Group();
  root.add(baseAnchor);
  const baseFlap = new THREE.Group();
  baseAnchor.add(baseFlap);

  const disc = createCircleDisc(
    R,
    C[0],
    isStraightEdgeBase,
    sharedBorderMat,
    disposables,
    overlapTargets
  );
  if (isStraightEdgeBase) {
    // Extends outward along +X from the straight slant edge
    disc.position.set(R, 0, 0);
  } else {
    // Extends outward along +Z (T_r) from the curved rim
    disc.position.set(0, 0, R);
  }
  baseFlap.add(disc);

  // Diagnostics for invalid cone nets
  const diagnosticsGroup = new THREE.Group();
  diagnosticsGroup.visible = false;
  root.add(diagnosticsGroup);

  if (!meta.isValid) {
    const dashMat = new THREE.LineDashedMaterial({
      color: DASH_COLOR,
      dashSize: 0.014,
      gapSize: 0.009,
    });
    disposables.push(dashMat);

    const sb = Math.sin(betaEnd);
    const cb = Math.cos(betaEnd);

    if (isStraightEdgeBase) {
      // Open circular base at closed cone rim
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= SEGMENTS; i++) {
        const a = (i / SEGMENTS) * Math.PI * 2;
        pts.push(
          new THREE.Vector3(
            L * sb * Math.sin(a),
            L * sb * cb * (1 - Math.cos(a)) + 0.002,
            L * (sb * sb * Math.cos(a) + cb * cb)
          )
        );
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      disposables.push(geo);
      const line = new THREE.Line(geo, dashMat);
      line.computeLineDistances();
      diagnosticsGroup.add(line);
    } else if (isSmallSector) {
      // Open triangular wedge gap between the two slant edges on top of the cone
      const a0 = phiTarget * 0.5;
      const a1 = 2 * Math.PI - phiTarget * 0.5;
      const pts: THREE.Vector3[] = [new THREE.Vector3(0, 0.002, 0)];
      for (let i = 0; i <= 8; i++) {
        const a = THREE.MathUtils.lerp(a0, a1, i / 8);
        pts.push(
          new THREE.Vector3(
            L * sb * Math.sin(a),
            L * sb * cb * (1 - Math.cos(a)) + 0.002,
            L * (sb * sb * Math.cos(a) + cb * cb)
          )
        );
      }
      pts.push(new THREE.Vector3(0, 0.002, 0));
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      disposables.push(geo);
      const line = new THREE.Line(geo, dashMat);
      line.computeLineDistances();
      diagnosticsGroup.add(line);
    }
  }

  const baseU = meta.index === 1 ? 0.24 : 0;

  const setFold = (t: number) => {
    const clamped = THREE.MathUtils.clamp(t, 0, 1);
    const phi = THREE.MathUtils.lerp(thetaSector, phiTarget, clamped);
    const sinBeta = THREE.MathUtils.clamp(thetaSector / phi, 0.01, 1);
    const cosBeta = Math.sqrt(Math.max(0, 1 - sinBeta * sinBeta));

    const posAttr = latGeo.attributes.position as THREE.BufferAttribute;
    const bPosAttr = borderGeo.attributes.position as THREE.BufferAttribute;

    // Apex at (0, 0, 0)
    posAttr.setXYZ(0, 0, 0, 0);
    bPosAttr.setXYZ(0, 0, 0.0008, 0);

    for (let i = 0; i <= SEGMENTS; i++) {
      const u = i / SEGMENTS - 0.5;
      const alpha = u * phi;
      const sinA = Math.sin(alpha);
      const cosA = Math.cos(alpha);

      const x = L * sinBeta * sinA;
      const y = L * sinBeta * cosBeta * (1 - cosA);
      const z = L * (sinBeta * sinBeta * cosA + cosBeta * cosBeta);

      posAttr.setXYZ(i + 1, x, y, z);
      bPosAttr.setXYZ(i + 1, x, y + 0.0008, z);
    }
    bPosAttr.setXYZ(SEGMENTS + 2, 0, 0.0008, 0);

    posAttr.needsUpdate = true;
    bPosAttr.needsUpdate = true;
    latGeo.computeVertexNormals();

    if (isStraightEdgeBase) {
      // Base attached to straight right slant edge (u = +0.5) at midpoint d = L * 0.56
      const d = L * 0.56;
      const alpha = 0.5 * phi;
      const sinA = Math.sin(alpha);
      const cosA = Math.cos(alpha);

      const px = d * sinBeta * sinA;
      const py = d * sinBeta * cosBeta * (1 - cosA);
      const pz = d * (sinBeta * sinBeta * cosA + cosBeta * cosBeta);

      _vecTr.set(
        sinBeta * sinA,
        sinBeta * cosBeta * (1 - cosA),
        sinBeta * sinBeta * cosA + cosBeta * cosBeta
      ).normalize();
      _vecTa.set(cosA, cosBeta * sinA, -sinBeta * sinA).normalize();
      _vecNin.crossVectors(_vecTr, _vecTa).normalize();

      _basisMat.makeBasis(_vecTa, _vecNin, _vecTr);
      baseAnchor.position.set(px, py, pz);
      baseAnchor.quaternion.setFromRotationMatrix(_basisMat);
      // Hinges upward around the straight edge (+Z = T_r)
      baseFlap.rotation.set(0, 0, clamped * Math.PI * 0.48);
    } else {
      // Base attached along the curved rim at u = baseU
      const alpha = baseU * phi;
      const sinA = Math.sin(alpha);
      const cosA = Math.cos(alpha);

      const px = L * sinBeta * sinA;
      const py = L * sinBeta * cosBeta * (1 - cosA);
      const pz = L * (sinBeta * sinBeta * cosA + cosBeta * cosBeta);

      _vecTr.set(
        sinBeta * sinA,
        sinBeta * cosBeta * (1 - cosA),
        sinBeta * sinBeta * cosA + cosBeta * cosBeta
      ).normalize();
      _vecTa.set(cosA, cosBeta * sinA, -sinBeta * sinA).normalize();
      _vecNin.crossVectors(_vecTr, _vecTa).normalize();

      _basisMat.makeBasis(_vecTa, _vecNin, _vecTr);
      baseAnchor.position.set(px, py, pz);
      baseAnchor.quaternion.setFromRotationMatrix(_basisMat);
      // Rotates +Z (T_r) toward +Y (N_in) by (PI/2 + betaEnd) so disc closes watertight at t = 1
      baseFlap.rotation.set(-(Math.PI / 2 + betaEnd) * clamped, 0, 0);
    }
  };

  const setShowDiagnostics = (show: boolean) => {
    diagnosticsGroup.visible = show && !meta.isValid;
    for (let i = 0; i < overlapTargets.length; i++) {
      const item = overlapTargets[i];
      if (show && !meta.isValid) {
        item.mat.color.setHex(OVERLAP_COLOR);
        item.mat.emissive.setHex(0x991b1b);
        item.mat.emissiveIntensity = 0.22;
        item.mat.transparent = true;
        item.mat.opacity = 0.65;
      } else {
        item.mat.color.setHex(item.baseColor);
        item.mat.emissive.setHex(0x000000);
        item.mat.emissiveIntensity = 0;
        item.mat.transparent = false;
        item.mat.opacity = 1;
      }
      item.mat.needsUpdate = true;
    }
  };

  setFold(0);

  const dispose = () => {
    for (let i = 0; i < disposables.length; i++) {
      disposables[i].dispose();
    }
  };

  return { meta, root, setFold, setShowDiagnostics, dispose };
}
