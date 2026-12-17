import * as THREE from 'three';
import { PASTEL_FACE_COLORS } from './solidsCatalog';
import { FoldingNetInstance, NetMeta } from './types';

type Vec2 = [number, number];

interface FaceNodeSpec {
  verts: Vec2[];
  colorHex: number;
  isBase?: boolean;
  isOverlap?: boolean;
  children?: ChildAttachmentSpec[];
}

interface ChildAttachmentSpec {
  edgeIndex: number;
  foldAngle: number;
  node: FaceNodeSpec;
}

interface OpenOutlineSpec {
  points: [number, number, number][];
}

const BORDER_COLOR = 0x1e293b;
const OVERLAP_COLOR = 0xef4444;
const DASH_COLOR = 0xdc2626;
const STAR_COLOR = 0xf59e0b;

function centeredRectVerts(w: number, d: number): Vec2[] {
  const hw = w / 2;
  const hd = d / 2;
  return [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
}

function childRectVerts(w: number, d: number): Vec2[] {
  const hw = w / 2;
  return [
    [-hw, 0],
    [-hw, -d],
    [hw, -d],
    [hw, 0],
  ];
}

function childTriVerts(baseLen: number, h: number, ax = 0): Vec2[] {
  const hb = baseLen / 2;
  return [
    [-hb, 0],
    [ax, -h],
    [hb, 0],
  ];
}

function centeredEquilateralTriVerts(s: number): Vec2[] {
  const h = (s * Math.sqrt(3)) / 2;
  const r = h / 3;
  return [
    [-s / 2, -r],
    [s / 2, -r],
    [0, 2 * r],
  ];
}

/** Lightweight unlit gold star marker on fixed base face */
function createStarMarker(outerRadius: number): {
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

/** Creates a low-poly polygon face with lightweight MeshLambertMaterial + single crisp dark border */
function createPolygonFace(
  verts: Vec2[],
  colorHex: number,
  isOverlap: boolean,
  isBase: boolean,
  sharedBorderMat: THREE.LineBasicMaterial,
  disposables: Array<{ dispose: () => void }>,
  overlapTargets: Array<{ mat: THREE.MeshLambertMaterial; baseColor: number }>
): THREE.Group {
  const faceGroup = new THREE.Group();

  const shape = new THREE.Shape();
  for (let i = verts.length - 1; i >= 0; i--) {
    const [vx, vz] = verts[i];
    if (i === verts.length - 1) shape.moveTo(vx, -vz);
    else shape.lineTo(vx, -vz);
  }
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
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
  faceGroup.add(mesh);

  // Single crisp dark border loop (shared material across all faces for minimal draw state switches)
  const linePts: THREE.Vector3[] = verts.map(([x, z]) => new THREE.Vector3(x, 0.0008, z));
  const borderGeo = new THREE.BufferGeometry().setFromPoints(linePts);
  disposables.push(borderGeo);
  faceGroup.add(new THREE.LineLoop(borderGeo, sharedBorderMat));

  if (isBase) {
    let cx = 0;
    let cz = 0;
    for (const [x, z] of verts) {
      cx += x;
      cz += z;
    }
    cx /= verts.length;
    cz /= verts.length;
    const star = createStarMarker(0.02);
    star.mesh.position.x = cx;
    star.mesh.position.z = cz;
    disposables.push(star.geo, star.mat);
    faceGroup.add(star.mesh);
  }

  return faceGroup;
}

function buildPolyhedronFromTree(
  meta: NetMeta,
  rootSpec: FaceNodeSpec,
  openOutlines: OpenOutlineSpec[] = [],
  rootOffset: [number, number] = [0, 0]
): FoldingNetInstance {
  const root = new THREE.Group();
  root.position.set(rootOffset[0], 0.002, rootOffset[1]);

  const disposables: Array<{ dispose: () => void }> = [];
  const hinges: Array<{ pivot: THREE.Group; targetAngle: number }> = [];
  const overlapTargets: Array<{ mat: THREE.MeshLambertMaterial; baseColor: number }> = [];

  const sharedBorderMat = new THREE.LineBasicMaterial({ color: BORDER_COLOR });
  disposables.push(sharedBorderMat);

  function attachNode(spec: FaceNodeSpec, parentContainer: THREE.Object3D) {
    const faceGroup = createPolygonFace(
      spec.verts,
      spec.colorHex,
      Boolean(spec.isOverlap),
      Boolean(spec.isBase),
      sharedBorderMat,
      disposables,
      overlapTargets
    );
    parentContainer.add(faceGroup);

    if (!spec.children) return;
    for (const child of spec.children) {
      const a = spec.verts[child.edgeIndex];
      const b = spec.verts[(child.edgeIndex + 1) % spec.verts.length];
      const mx = (a[0] + b[0]) * 0.5;
      const mz = (a[1] + b[1]) * 0.5;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len;
      const uz = dz / len;

      // Two nested groups (edgeAlign.rotation.y -> foldPivot.rotation.x) prevent gimbal coupling on oblique edges
      const edgeAlign = new THREE.Group();
      edgeAlign.position.set(mx, 0, mz);
      edgeAlign.rotation.y = Math.atan2(-uz, ux);
      faceGroup.add(edgeAlign);

      const foldPivot = new THREE.Group();
      edgeAlign.add(foldPivot);

      hinges.push({ pivot: foldPivot, targetAngle: child.foldAngle });
      attachNode(child.node, foldPivot);
    }
  }

  attachNode(rootSpec, root);

  const diagnosticsGroup = new THREE.Group();
  diagnosticsGroup.visible = false;
  root.add(diagnosticsGroup);

  if (openOutlines.length > 0) {
    const dashMat = new THREE.LineDashedMaterial({
      color: DASH_COLOR,
      dashSize: 0.014,
      gapSize: 0.009,
    });
    disposables.push(dashMat);

    for (const outline of openOutlines) {
      const pts = outline.points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
      if (pts.length > 1) pts.push(pts[0].clone());
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      disposables.push(geo);
      const line = new THREE.Line(geo, dashMat);
      line.computeLineDistances();
      diagnosticsGroup.add(line);
    }
  }

  const setFold = (t: number) => {
    const clamped = THREE.MathUtils.clamp(t, 0, 1);
    for (let i = 0; i < hinges.length; i++) {
      hinges[i].pivot.rotation.x = hinges[i].targetAngle * clamped;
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

  const dispose = () => {
    for (let i = 0; i < disposables.length; i++) {
      disposables[i].dispose();
    }
  };

  return { meta, root, setFold, setShowDiagnostics, dispose };
}

// ---------------------------------------------------------------------------
// 1. CUBE («Κύβος») — 2 VALID (Cross, Stair) + 2 INVALID (2x2 Flaps, 5-in-a-row)
// ---------------------------------------------------------------------------
export function buildCubeNet(meta: NetMeta): FoldingNetInstance {
  const s = meta.index === 3 ? 0.102 : 0.118;
  const h = s / 2;
  const HALF_PI = Math.PI / 2;
  const C = PASTEL_FACE_COLORS;
  const sq = () => childRectVerts(s, s);

  if (meta.index === 0) {
    // Valid 1: Classic Cross Net
    const spec: FaceNodeSpec = {
      verts: centeredRectVerts(s, s),
      colorHex: C[0],
      isBase: true,
      children: [
        {
          edgeIndex: 0,
          foldAngle: HALF_PI,
          node: {
            verts: sq(),
            colorHex: C[1],
            children: [
              {
                edgeIndex: 1,
                foldAngle: HALF_PI,
                node: { verts: sq(), colorHex: C[2] },
              },
            ],
          },
        },
        { edgeIndex: 1, foldAngle: HALF_PI, node: { verts: sq(), colorHex: C[3] } },
        { edgeIndex: 2, foldAngle: HALF_PI, node: { verts: sq(), colorHex: C[4] } },
        { edgeIndex: 3, foldAngle: HALF_PI, node: { verts: sq(), colorHex: C[5] } },
      ],
    };
    return buildPolyhedronFromTree(meta, spec, [], [0, 0.02]);
  }

  if (meta.index === 1) {
    // Valid 2: Stair Net (distinct 6 faces: Base, N, E, Top, W, S)
    const spec: FaceNodeSpec = {
      verts: centeredRectVerts(s, s),
      colorHex: C[0],
      isBase: true,
      children: [
        {
          edgeIndex: 0,
          foldAngle: HALF_PI,
          node: {
            verts: sq(),
            colorHex: C[1],
            children: [
              {
                edgeIndex: 2,
                foldAngle: HALF_PI,
                node: {
                  verts: sq(),
                  colorHex: C[3],
                  children: [
                    {
                      edgeIndex: 0,
                      foldAngle: HALF_PI,
                      node: { verts: sq(), colorHex: C[2] },
                    },
                  ],
                },
              },
            ],
          },
        },
        {
          edgeIndex: 3,
          foldAngle: HALF_PI,
          node: {
            verts: sq(),
            colorHex: C[5],
            children: [
              {
                edgeIndex: 0,
                foldAngle: HALF_PI,
                node: { verts: sq(), colorHex: C[4] },
              },
            ],
          },
        },
      ],
    };
    return buildPolyhedronFromTree(meta, spec, [], [0, 0.03]);
  }

  if (meta.index === 2) {
    // Invalid 1: 2x2-with-extra-flaps (East & East-of-North overlap; Top missing)
    const spec: FaceNodeSpec = {
      verts: centeredRectVerts(s, s),
      colorHex: C[0],
      isBase: true,
      children: [
        {
          edgeIndex: 0,
          foldAngle: HALF_PI,
          node: {
            verts: sq(),
            colorHex: C[1],
            children: [
              {
                edgeIndex: 2,
                foldAngle: HALF_PI,
                node: { verts: sq(), colorHex: C[2], isOverlap: true },
              },
            ],
          },
        },
        { edgeIndex: 1, foldAngle: HALF_PI, node: { verts: sq(), colorHex: C[3], isOverlap: true } },
        { edgeIndex: 2, foldAngle: HALF_PI, node: { verts: sq(), colorHex: C[4] } },
        { edgeIndex: 3, foldAngle: HALF_PI, node: { verts: sq(), colorHex: C[5] } },
      ],
    };
    const openTop: OpenOutlineSpec[] = [
      {
        points: [
          [-h, s + 0.002, -h],
          [h, s + 0.002, -h],
          [h, s + 0.002, h],
          [-h, s + 0.002, h],
        ],
      },
    ];
    return buildPolyhedronFromTree(meta, spec, openTop, [0, 0.01]);
  }

  // Invalid 2: 5-in-a-row horizontal net (both outer flaps fold onto Top; South wall open)
  const spec: FaceNodeSpec = {
    verts: centeredRectVerts(s, s),
    colorHex: C[0],
    isBase: true,
    children: [
      { edgeIndex: 0, foldAngle: HALF_PI, node: { verts: sq(), colorHex: C[1] } },
      {
        edgeIndex: 1,
        foldAngle: HALF_PI,
        node: {
          verts: sq(),
          colorHex: C[3],
          children: [
            {
              edgeIndex: 1,
              foldAngle: HALF_PI,
              node: { verts: sq(), colorHex: C[2], isOverlap: true },
            },
          ],
        },
      },
      {
        edgeIndex: 3,
        foldAngle: HALF_PI,
        node: {
          verts: sq(),
          colorHex: C[5],
          children: [
            {
              edgeIndex: 1,
              foldAngle: HALF_PI,
              node: { verts: sq(), colorHex: C[4], isOverlap: true },
            },
          ],
        },
      },
    ],
  };
  const openSouth: OpenOutlineSpec[] = [
    {
      points: [
        [-h, 0.002, h + 0.002],
        [h, 0.002, h + 0.002],
        [h, s, h + 0.002],
        [-h, s, h + 0.002],
      ],
    },
  ];
  return buildPolyhedronFromTree(meta, spec, openSouth, [0, 0.015]);
}

// ---------------------------------------------------------------------------
// 2. RECTANGULAR PRISM («Ορθογώνιο Παραλληλεπίπεδο») — 2 VALID + 2 INVALID
// ---------------------------------------------------------------------------
export function buildRectPrismNet(meta: NetMeta): FoldingNetInstance {
  const W = 0.145;
  const D = 0.095;
  const H = 0.075;
  const hw = W / 2;
  const hd = D / 2;
  const HALF_PI = Math.PI / 2;
  const C = PASTEL_FACE_COLORS;

  if (meta.index === 0) {
    // Valid 1: Classic matching cross net
    const spec: FaceNodeSpec = {
      verts: centeredRectVerts(W, D),
      colorHex: C[1],
      isBase: true,
      children: [
        {
          edgeIndex: 0,
          foldAngle: HALF_PI,
          node: {
            verts: childRectVerts(W, H),
            colorHex: C[0],
            children: [
              {
                edgeIndex: 1,
                foldAngle: HALF_PI,
                node: { verts: childRectVerts(W, D), colorHex: C[2] },
              },
            ],
          },
        },
        { edgeIndex: 1, foldAngle: HALF_PI, node: { verts: childRectVerts(D, H), colorHex: C[3] } },
        { edgeIndex: 2, foldAngle: HALF_PI, node: { verts: childRectVerts(W, H), colorHex: C[4] } },
        { edgeIndex: 3, foldAngle: HALF_PI, node: { verts: childRectVerts(D, H), colorHex: C[5] } },
      ],
    };
    return buildPolyhedronFromTree(meta, spec, [], [0, 0.02]);
  }

  if (meta.index === 1) {
    // Valid 2: Alternative net (East cap attached to Top face instead of Base)
    const spec: FaceNodeSpec = {
      verts: centeredRectVerts(W, D),
      colorHex: C[1],
      isBase: true,
      children: [
        {
          edgeIndex: 0,
          foldAngle: HALF_PI,
          node: {
            verts: childRectVerts(W, H),
            colorHex: C[0],
            children: [
              {
                edgeIndex: 1,
                foldAngle: HALF_PI,
                node: {
                  verts: childRectVerts(W, D),
                  colorHex: C[2],
                  children: [
                    {
                      edgeIndex: 2,
                      foldAngle: HALF_PI,
                      node: { verts: childRectVerts(D, H), colorHex: C[3] },
                    },
                  ],
                },
              },
            ],
          },
        },
        { edgeIndex: 2, foldAngle: HALF_PI, node: { verts: childRectVerts(W, H), colorHex: C[4] } },
        { edgeIndex: 3, foldAngle: HALF_PI, node: { verts: childRectVerts(D, H), colorHex: C[5] } },
      ],
    };
    return buildPolyhedronFromTree(meta, spec, [], [0, 0.02]);
  }

  if (meta.index === 2) {
    // Invalid 1: Mismatched edge lengths (Top too narrow + side caps too tall!)
    const shortTopD = D * 0.56;
    const tallSideH = H * 1.44;
    const spec: FaceNodeSpec = {
      verts: centeredRectVerts(W, D),
      colorHex: C[1],
      isBase: true,
      children: [
        {
          edgeIndex: 0,
          foldAngle: HALF_PI,
          node: {
            verts: childRectVerts(W, H),
            colorHex: C[0],
            children: [
              {
                edgeIndex: 1,
                foldAngle: HALF_PI,
                node: { verts: childRectVerts(W, shortTopD), colorHex: C[2], isOverlap: true },
              },
            ],
          },
        },
        {
          edgeIndex: 1,
          foldAngle: HALF_PI,
          node: { verts: childRectVerts(D, tallSideH), colorHex: C[3], isOverlap: true },
        },
        { edgeIndex: 2, foldAngle: HALF_PI, node: { verts: childRectVerts(W, H), colorHex: C[4] } },
        {
          edgeIndex: 3,
          foldAngle: HALF_PI,
          node: { verts: childRectVerts(D, tallSideH), colorHex: C[5], isOverlap: true },
        },
      ],
    };
    const openTopGap: OpenOutlineSpec[] = [
      {
        points: [
          [-hw, H + 0.002, -hd + shortTopD],
          [hw, H + 0.002, -hd + shortTopD],
          [hw, H + 0.002, hd],
          [-hw, H + 0.002, hd],
        ],
      },
    ];
    return buildPolyhedronFromTree(meta, spec, openTopGap, [0, 0.015]);
  }

  // Invalid 2: Both end caps on East side (overlap on East; West face open)
  const spec: FaceNodeSpec = {
    verts: centeredRectVerts(W, D),
    colorHex: C[1],
    isBase: true,
    children: [
      {
        edgeIndex: 0,
        foldAngle: HALF_PI,
        node: {
          verts: childRectVerts(W, H),
          colorHex: C[0],
          children: [
            {
              edgeIndex: 1,
              foldAngle: HALF_PI,
              node: {
                verts: childRectVerts(W, D),
                colorHex: C[2],
                children: [
                  {
                    edgeIndex: 2,
                    foldAngle: HALF_PI,
                    node: { verts: childRectVerts(D, H), colorHex: C[5], isOverlap: true },
                  },
                ],
              },
            },
          ],
        },
      },
      {
        edgeIndex: 1,
        foldAngle: HALF_PI,
        node: { verts: childRectVerts(D, H), colorHex: C[3], isOverlap: true },
      },
      { edgeIndex: 2, foldAngle: HALF_PI, node: { verts: childRectVerts(W, H), colorHex: C[4] } },
    ],
  };
  const openWest: OpenOutlineSpec[] = [
    {
      points: [
        [-hw - 0.002, 0.002, -hd],
        [-hw - 0.002, 0.002, hd],
        [-hw - 0.002, H, hd],
        [-hw - 0.002, H, -hd],
      ],
    },
  ];
  return buildPolyhedronFromTree(meta, spec, openWest, [0, 0.02]);
}

// ---------------------------------------------------------------------------
// 3. SQUARE PYRAMID («Τετραγωνική Πυραμίδα») — 2 VALID + 2 INVALID
// ---------------------------------------------------------------------------
export function buildSquarePyramidNet(meta: NetMeta): FoldingNetInstance {
  const s = 0.14;
  const a = s / 2;
  const hs = 0.136;
  const H = Math.sqrt(hs * hs - a * a);
  const foldBase = Math.PI - Math.acos(a / hs);
  const foldLat = Math.acos((a / hs) * (a / hs));

  const leg = Math.sqrt(a * a + hs * hs);
  const cxRight = (leg * leg - s * s) / (2 * leg);
  const czRight = Math.sqrt(Math.max(0.0001, leg * leg - (cxRight + leg / 2) ** 2));

  const C = PASTEL_FACE_COLORS;
  const baseTri = () => childTriVerts(s, hs, 0);
  const obliqueTriRight = () => childTriVerts(leg, czRight, cxRight);

  if (meta.index === 0) {
    // Valid 1: Classic Star Net
    const spec: FaceNodeSpec = {
      verts: centeredRectVerts(s, s),
      colorHex: C[2],
      isBase: true,
      children: [
        { edgeIndex: 0, foldAngle: foldBase, node: { verts: baseTri(), colorHex: C[0] } },
        { edgeIndex: 1, foldAngle: foldBase, node: { verts: baseTri(), colorHex: C[1] } },
        { edgeIndex: 2, foldAngle: foldBase, node: { verts: baseTri(), colorHex: C[3] } },
        { edgeIndex: 3, foldAngle: foldBase, node: { verts: baseTri(), colorHex: C[4] } },
      ],
    };
    return buildPolyhedronFromTree(meta, spec);
  }

  if (meta.index === 1) {
    // Valid 2: Non-star net (East triangle hinged cleanly along North's oblique slant edge)
    const spec: FaceNodeSpec = {
      verts: centeredRectVerts(s, s),
      colorHex: C[2],
      isBase: true,
      children: [
        {
          edgeIndex: 0,
          foldAngle: foldBase,
          node: {
            verts: baseTri(),
            colorHex: C[0],
            children: [
              {
                edgeIndex: 1,
                foldAngle: foldLat,
                node: { verts: obliqueTriRight(), colorHex: C[1] },
              },
            ],
          },
        },
        { edgeIndex: 2, foldAngle: foldBase, node: { verts: baseTri(), colorHex: C[3] } },
        { edgeIndex: 3, foldAngle: foldBase, node: { verts: baseTri(), colorHex: C[4] } },
      ],
    };
    return buildPolyhedronFromTree(meta, spec);
  }

  if (meta.index === 2) {
    // Invalid 1: Overlapping triangles on East side; South face open
    const spec: FaceNodeSpec = {
      verts: centeredRectVerts(s, s),
      colorHex: C[2],
      isBase: true,
      children: [
        {
          edgeIndex: 0,
          foldAngle: foldBase,
          node: {
            verts: baseTri(),
            colorHex: C[0],
            children: [
              {
                edgeIndex: 1,
                foldAngle: foldLat,
                node: { verts: obliqueTriRight(), colorHex: C[3], isOverlap: true },
              },
            ],
          },
        },
        { edgeIndex: 1, foldAngle: foldBase, node: { verts: baseTri(), colorHex: C[1], isOverlap: true } },
        { edgeIndex: 3, foldAngle: foldBase, node: { verts: baseTri(), colorHex: C[4] } },
      ],
    };
    const openSouth: OpenOutlineSpec[] = [
      {
        points: [
          [-a, 0.002, a],
          [a, 0.002, a],
          [0, H, 0],
        ],
      },
    ];
    return buildPolyhedronFromTree(meta, spec, openSouth);
  }

  // Invalid 2: Wrong rectangular base (too wide / shallow so triangles miss the apex & clash)
  const wBad = s * 1.42;
  const dBad = s * 0.68;
  const hwBad = wBad / 2;
  const hdBad = dBad / 2;
  const spec: FaceNodeSpec = {
    verts: centeredRectVerts(wBad, dBad),
    colorHex: C[2],
    isBase: true,
    children: [
      { edgeIndex: 0, foldAngle: foldBase, node: { verts: childTriVerts(wBad, hs, 0), colorHex: C[0], isOverlap: true } },
      { edgeIndex: 1, foldAngle: foldBase, node: { verts: childTriVerts(dBad, hs * 0.72, 0), colorHex: C[1] } },
      { edgeIndex: 2, foldAngle: foldBase, node: { verts: childTriVerts(wBad, hs, 0), colorHex: C[3], isOverlap: true } },
      { edgeIndex: 3, foldAngle: foldBase, node: { verts: childTriVerts(dBad, hs * 0.72, 0), colorHex: C[4] } },
    ],
  };
  const openGaps: OpenOutlineSpec[] = [
    {
      points: [
        [hwBad, 0.002, -hdBad],
        [hwBad, 0.002, hdBad],
        [0, H * 0.92, 0],
      ],
    },
    {
      points: [
        [-hwBad, 0.002, -hdBad],
        [-hwBad, 0.002, hdBad],
        [0, H * 0.92, 0],
      ],
    },
  ];
  return buildPolyhedronFromTree(meta, spec, openGaps);
}

// ---------------------------------------------------------------------------
// 4. TRIANGULAR PYRAMID («Τριγωνική Πυραμίδα») — 2 VALID + 2 INVALID
// ---------------------------------------------------------------------------
export function buildTriangularPyramidNet(meta: NetMeta): FoldingNetInstance {
  const s = 0.165;
  const h = (s * Math.sqrt(3)) / 2;
  const r = h / 3;
  const H = s * Math.sqrt(2 / 3);
  const foldAngle = Math.PI - Math.acos(1 / 3);
  const C = PASTEL_FACE_COLORS;
  const eqTri = () => childTriVerts(s, h, 0);

  const vNW: [number, number, number] = [-s / 2, 0.002, -r];
  const vNE: [number, number, number] = [s / 2, 0.002, -r];
  const vS: [number, number, number] = [0, 0.002, 2 * r];
  const vApex: [number, number, number] = [0, H, 0];

  if (meta.index === 0) {
    // Valid 1: Classic 4-triangle star net
    const spec: FaceNodeSpec = {
      verts: centeredEquilateralTriVerts(s),
      colorHex: C[4],
      isBase: true,
      children: [
        { edgeIndex: 0, foldAngle, node: { verts: eqTri(), colorHex: C[0] } },
        { edgeIndex: 1, foldAngle, node: { verts: eqTri(), colorHex: C[1] } },
        { edgeIndex: 2, foldAngle, node: { verts: eqTri(), colorHex: C[2] } },
      ],
    };
    return buildPolyhedronFromTree(meta, spec);
  }

  if (meta.index === 1) {
    // Valid 2: Parallelogram / strip net of 4 equilateral triangles
    const spec: FaceNodeSpec = {
      verts: centeredEquilateralTriVerts(s),
      colorHex: C[4],
      isBase: true,
      children: [
        {
          edgeIndex: 0,
          foldAngle,
          node: {
            verts: eqTri(),
            colorHex: C[0],
            children: [
              {
                edgeIndex: 1,
                foldAngle,
                node: { verts: eqTri(), colorHex: C[1] },
              },
            ],
          },
        },
        { edgeIndex: 2, foldAngle, node: { verts: eqTri(), colorHex: C[2] } },
      ],
    };
    return buildPolyhedronFromTree(meta, spec, [], [-0.015, 0.015]);
  }

  if (meta.index === 2) {
    // Invalid 1: Overlapping SE face; SW face open
    const spec: FaceNodeSpec = {
      verts: centeredEquilateralTriVerts(s),
      colorHex: C[4],
      isBase: true,
      children: [
        {
          edgeIndex: 0,
          foldAngle,
          node: {
            verts: eqTri(),
            colorHex: C[0],
            children: [
              {
                edgeIndex: 1,
                foldAngle,
                node: { verts: eqTri(), colorHex: C[3], isOverlap: true },
              },
            ],
          },
        },
        { edgeIndex: 1, foldAngle, node: { verts: eqTri(), colorHex: C[1], isOverlap: true } },
      ],
    };
    const openSW: OpenOutlineSpec[] = [{ points: [vS, vNW, vApex] }];
    return buildPolyhedronFromTree(meta, spec, openSW, [-0.01, 0.015]);
  }

  // Invalid 2: 4th triangle hinges back onto the Base (overlap with Base; SW face open!)
  const spec: FaceNodeSpec = {
    verts: centeredEquilateralTriVerts(s),
    colorHex: C[4],
    isBase: true,
    children: [
      {
        edgeIndex: 0,
        foldAngle,
        node: {
          verts: eqTri(),
          colorHex: C[0],
          children: [
            {
              edgeIndex: 1,
              foldAngle,
              node: {
                verts: eqTri(),
                colorHex: C[1],
                children: [
                  {
                    edgeIndex: 1,
                    foldAngle,
                    node: { verts: eqTri(), colorHex: C[3], isOverlap: true },
                  },
                ],
              },
            },
          ],
        },
      },
    ],
  };
  const openSW2: OpenOutlineSpec[] = [
    { points: [vS, vNW, vApex] },
    { points: [vNW, vNE, vS] },
  ];
  return buildPolyhedronFromTree(meta, spec, openSW2, [-0.02, 0.01]);
}
