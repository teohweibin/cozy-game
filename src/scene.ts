import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const grad = (() => {
  const t = new THREE.DataTexture(new Uint8Array([150, 190, 225, 255]), 4, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();
export type Mat = THREE.MeshToonMaterial;
export const mat = (c: string, _rough = 0.92, extra: Partial<THREE.MeshToonMaterialParameters> = {}): Mat =>
  new THREE.MeshToonMaterial({ color: c, gradientMap: grad, ...extra });
const M = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o;
};
let seed = 11;
export const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// river runs along +z (toward the viewer), centered on x = 0
export const RIVER_W = 7.2;
export const riverX = (z: number) => Math.sin(z * 0.11) * 1.1;
export const bedY = (x: number, z: number) => {
  const d = Math.abs(x - riverX(z)) / (RIVER_W / 2);
  return -0.55 - 0.9 * Math.max(0, 1 - d * d);
};
export const WATER_Y = -0.18;

export type Built = {
  root: THREE.Group;
  rocks: { x: number; z: number; r: number }[];
  windowLight: THREE.PointLight;
  roomLight: THREE.PointLight;
  windowMats: THREE.MeshStandardMaterial[];
  leafMats: Mat[];
  treeGroups: THREE.Group[];
  lanternMat: THREE.MeshStandardMaterial;
};

export function buildWorld(): Built {
  const root = new THREE.Group();
  const leafMats: Mat[] = [];

  // terrain: soft banks that dip to the river bed
  const SX = 90, SZ = 90, W = 70, D = 80;
  const tg = new THREE.PlaneGeometry(W, D, SX, SZ);
  tg.rotateX(-Math.PI / 2);
  const pos = tg.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const moss = new THREE.Color("#7f9279"), moss2 = new THREE.Color("#93a38a"), sand = new THREE.Color("#b9b79f"), pebble = new THREE.Color("#8d958c");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i) - 8;
    const dx = x - riverX(z), ad = Math.abs(dx);
    const half = RIVER_W / 2;
    let y: number;
    if (ad < half) y = bedY(x, z);
    else {
      const t = Math.min(1, (ad - half) / 2.6);
      y = -0.55 + (0.55 + 0.9 + Math.sin(x * 0.35 + z * 0.2) * 0.1 + Math.cos(z * 0.5) * 0.06) * (1 - Math.pow(1 - t, 2)) * 1.0;
      y += Math.max(0, ad - 5) * 0.07 + (z < -14 ? (z + 14) * -0.05 : 0);
      if (z < -22) y += (z + 22) * -0.18;
    }
    pos.setY(i, y);
    const c = new THREE.Color();
    if (ad < half) c.copy(pebble).lerp(sand, 0.4 + 0.3 * Math.sin(x * 3.1 + z * 2.3));
    else if (ad < half + 1.4) c.copy(sand).lerp(moss2, (ad - half) / 1.4);
    else c.copy(moss).lerp(moss2, 0.5 + 0.5 * Math.sin(x * 0.7 + z * 0.4));
    col.set([c.r, c.g, c.b], i * 3);
  }
  tg.setAttribute("color", new THREE.BufferAttribute(col, 3));
  tg.computeVertexNormals();
  const terrain = new THREE.Mesh(tg, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: grad }));
  terrain.position.set(0, 0, 8); terrain.receiveShadow = true; terrain.name = "terrain";
  root.add(terrain);
  terrain.updateMatrixWorld(true);
  const rc = new THREE.Raycaster();
  const groundY = (x: number, z: number) => { rc.set(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0)); const h = rc.intersectObject(terrain)[0]; return h ? h.point.y : 0; };

  // distant misty ridges
  const ridge = (z: number, h: number, c: string, s: number) => {
    const g = new THREE.PlaneGeometry(220, 40, 60, 1); const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), top = p.getY(i) > 0; p.setY(i, top ? h + Math.sin(x * 0.05 * s) * h * 0.4 + Math.sin(x * 0.13 * s + 2) * h * 0.2 : -4); }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, fog: true })); m.position.set(0, 0, z); return m;
  };
  root.add(ridge(-58, 11, "#6c7f7a", 1), ridge(-76, 17, "#7e908c", 0.8), ridge(-98, 24, "#93a3a0", 0.6));

  // arched stone bridge (single span), crosses the river at z = -2
  const stone = mat("#b4b8ad", 0.95), stone2 = mat("#a2a79d", 0.95);
  const bridge = new THREE.Group();
  const BW = 3.0, SPAN = 3.4, TH = 0.9;
  const arch = new THREE.Shape();
  arch.moveTo(-6, -1.6); arch.lineTo(6, -1.6); arch.lineTo(6, 1.5);
  for (let i = 0; i <= 28; i++) { const a = (i / 28) * Math.PI; arch.lineTo(6 - (Math.cos(a) * -1 + 1) * 0 - 0, 0); break; }
  const prof = new THREE.Shape();
  const xs = 6.4;
  prof.moveTo(-xs, -1.4);
  prof.lineTo(-xs, 0.2);
  for (let i = 0; i <= 16; i++) { const t = i / 16; prof.lineTo(-xs + t * xs * 2, 0.2 + Math.sin(t * Math.PI) * 1.05); }
  prof.lineTo(xs, -1.4);
  const hole = new THREE.Path();
  hole.moveTo(-SPAN, -1.4);
  for (let i = 0; i <= 24; i++) { const a = Math.PI - (i / 24) * Math.PI; hole.lineTo(Math.cos(a) * SPAN, Math.sin(a) * 1.85 - 0.1); }
  hole.lineTo(SPAN, -1.4); hole.lineTo(-SPAN, -1.4);
  prof.holes.push(hole);
  const bg = new THREE.ExtrudeGeometry(prof, { depth: BW, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 3, curveSegments: 20 });
  bg.translate(0, 0, -BW / 2);
  const body = M(bg, stone); bridge.add(body);
  // arch ring: voussoir stones on both faces, plus coping blocks on the parapets
  const vA = mat("#c4c7ba"), vB = mat("#aeb2a6");
  const NV = 23;
  for (let i = 0; i < NV; i++) {
    const a = Math.PI - ((i + 0.5) / NV) * Math.PI;
    const cx = Math.cos(a) * SPAN, cy = Math.sin(a) * 1.85 - 0.1;
    const nx = Math.cos(a) / SPAN, ny = Math.sin(a) / 1.85, nl = Math.hypot(nx, ny);
    const ang = Math.atan2(ny, nx);
    for (const side of [-1, 1]) {
      const v = M(new RoundedBoxGeometry(0.46, 0.36, 0.14, 2, 0.04), i % 2 ? vA : vB, cx + (nx / nl) * 0.22, cy + (ny / nl) * 0.22, side * (BW / 2 + 0.03));
      v.rotation.z = ang; bridge.add(v);
    }
  }
  for (let i = 0; i < 11; i++) {
    const t = (i + 0.5) / 11, px = -xs + 0.35 + t * (xs * 2 - 0.7), py = 0.2 + Math.sin(t * Math.PI) * 1.05 + 0.5;
    for (const side of [-1, 1]) {
      const c = M(new RoundedBoxGeometry(1.0, 0.16, 0.34, 2, 0.05), i % 2 ? vA : vB, px, py, side * (BW / 2 - 0.12));
      c.rotation.z = Math.cos(t * Math.PI) * 0.17; bridge.add(c);
    }
  }
  // parapets
  for (const side of [-1, 1]) {
    const pw = new THREE.Shape();
    pw.moveTo(-xs + 0.2, 0.2);
    for (let i = 0; i <= 16; i++) { const t = i / 16; pw.lineTo(-xs + 0.2 + t * (xs * 2 - 0.4), 0.2 + Math.sin(t * Math.PI) * 1.05); }
    for (let i = 16; i >= 0; i--) { const t = i / 16; pw.lineTo(-xs + 0.2 + t * (xs * 2 - 0.4), 0.2 + Math.sin(t * Math.PI) * 1.05 + 0.42); }
    const pg = new THREE.ExtrudeGeometry(pw, { depth: 0.22, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
    const m = M(pg, stone2, 0, 0, side * (BW / 2 - 0.12) - 0.11); bridge.add(m);
  }
  // abutment blocks for the bridge heads
  for (const s of [-1, 1]) bridge.add(M(new RoundedBoxGeometry(2.2, 1.4, BW + 0.2, 3, 0.12), stone2, s * (xs + 0.9), -0.5, 0));
  bridge.rotation.y = 0; bridge.position.set(riverX(-2), 0.12, -2);
  root.add(bridge);

  // rocks
  const rocks: { x: number; z: number; r: number }[] = [];
  const rockMat = [mat("#8a9088", 0.96), mat("#9aa099", 0.96), mat("#7c847d", 0.96)];
  const addRock = (x: number, z: number, r: number, inWater = false) => {
    const g = new THREE.IcosahedronGeometry(r, 2); const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const k = 1 + (Math.sin(p.getX(i) * 5.1 + p.getZ(i) * 3.7) * 0.12); p.setXYZ(i, p.getX(i) * k * 1.15, p.getY(i) * k * 0.72, p.getZ(i) * k); }
    g.computeVertexNormals();
    const y = inWater ? WATER_Y + r * 0.12 : Math.max(bedY(x, z), 0) + r * 0.3;
    const m = M(g, rockMat[(rnd() * 3) | 0], x, y, z); m.rotation.y = rnd() * 6; root.add(m);
    if (inWater) rocks.push({ x, z, r: r * 1.15 });
    return m;
  };
  [[-0.9, 5.6, 0.62], [1.6, 9.2, 0.5], [-1.6, 12.5, 0.42], [0.8, 2.0, 0.55], [-2.0, 7.0, 0.35]].forEach(([x, z, r]) => addRock(x + riverX(z), z, r, true));
  for (let i = 0; i < 46; i++) { const z = -14 + rnd() * 40, s = rnd() > 0.5 ? 1 : -1, x = riverX(z) + s * (RIVER_W / 2 + 0.2 + rnd() * 1.6); addRock(x, z, 0.12 + rnd() * 0.3); }
  for (let i = 0; i < 40; i++) { const z = -10 + rnd() * 34; addRock(riverX(z) + (rnd() - 0.5) * (RIVER_W - 1.2), z, 0.05 + rnd() * 0.1).position.y = bedY(riverX(z), z) + 0.04; }

  // reeds & water grass along banks
  const reedMat = mat("#7c9470", 0.9, { side: THREE.DoubleSide });
  leafMats.push(reedMat);
  const blade = new THREE.PlaneGeometry(0.07, 1, 1, 4); blade.translate(0, 0.5, 0);
  const bp = blade.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bp.count; i++) { const y = bp.getY(i); bp.setX(i, bp.getX(i) * (1 - y * 0.7) + y * y * 0.12); }
  blade.computeVertexNormals();
  const REEDS = 700, reeds = new THREE.InstancedMesh(blade, reedMat, REEDS);
  const dm = new THREE.Object3D();
  for (let i = 0; i < REEDS; i++) {
    const z = -16 + rnd() * 44, s = rnd() > 0.5 ? 1 : -1, x = riverX(z) + s * (RIVER_W / 2 - 0.35 + rnd() * 1.8);
    dm.position.set(x, Math.max(-0.35, bedY(x, z)) + 0.02, z); dm.rotation.set((rnd() - 0.5) * 0.4, rnd() * 6, (rnd() - 0.5) * 0.4);
    const sc = 0.6 + rnd() * 1.1; dm.scale.set(1, sc, 1); dm.updateMatrix(); reeds.setMatrixAt(i, dm.matrix);
  }
  reeds.receiveShadow = true; root.add(reeds);

  // house (right of the bridge, behind): tiled roof with deep eaves, timber frame, lattice windows, porch, chimney, courtyard wall
  const house = new THREE.Group();
  const wall = mat("#ddd9c8", 0.95), wallLow = mat("#c9c6b4", 0.95), wood = mat("#6e5a48", 0.9), woodDark = mat("#54443a", 0.9);
  const tile = mat("#5d6c70", 0.85), tile2 = mat("#4f5d61", 0.85), tileCap = mat("#3f4b50", 0.85), stoneM = mat("#a9aca1"), stoneD = mat("#979b90");
  // footing
  house.add(M(new RoundedBoxGeometry(7.2, 0.5, 5.2, 3, 0.1), stoneM, 0, 0.25, 0));
  house.add(M(new RoundedBoxGeometry(6.4, 0.22, 4.4, 2, 0.06), stoneD, 0, 0.58, 0));
  // walls: hollow room shell, open on the front so the interior shows through the shoji
  house.add(M(new RoundedBoxGeometry(6.2, 2.9, 0.16, 2, 0.04), wall, 0, 2.05, -2.05)); // back wall
  for (const x of [-3.05, 3.05]) house.add(M(new RoundedBoxGeometry(0.16, 2.9, 4.2, 2, 0.04), wall, x, 2.05, 0)); // side walls
  house.add(M(new RoundedBoxGeometry(6.2, 0.14, 4.3, 2, 0.04), woodDark, 0, 3.45, 0)); // ceiling
  for (let i = 0; i < 5; i++) house.add(M(new RoundedBoxGeometry(6.0, 0.16, 0.12, 1, 0.03), wood, 0, 3.34, -1.7 + i * 0.85)); // ceiling beams
  for (const x of [-3.1, -1.55, 0, 1.55, 3.1]) house.add(M(new RoundedBoxGeometry(0.2, 2.65, 0.22, 2, 0.05), wood, x, 1.95, 2.13));
  for (const y of [0.74, 3.14]) house.add(M(new RoundedBoxGeometry(6.4, 0.16, 0.2, 2, 0.04), wood, 0, y, 2.14));
  for (const x of [-3.1, 3.1]) house.add(M(new RoundedBoxGeometry(0.2, 2.65, 0.22, 2, 0.05), wood, x, 1.95, -2.1));
  // engawa: raised timber veranda along the front
  house.add(M(new RoundedBoxGeometry(6.8, 0.14, 1.5, 2, 0.04), woodDark, 0, 0.74, 2.95));
  for (let i = 0; i < 10; i++) house.add(M(new RoundedBoxGeometry(6.7, 0.02, 0.05, 1, 0.01), mat("#3f322a"), 0, 0.82, 2.25 + i * 0.145));
  house.add(M(new RoundedBoxGeometry(7.0, 0.1, 0.1, 1, 0.03), wood, 0, 0.62, 3.72));
  for (const x of [-3.3, -1.1, 1.1, 3.3]) house.add(M(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 8, 1), stoneD, x, 0.43, 3.55));
  // diagonal braces on the gable end
  for (const sd of [-1, 1]) { const b = M(new RoundedBoxGeometry(1.5, 0.11, 0.14, 1, 0.03), wood, 3.2, 2.6, sd * 1.0); b.rotation.set(0, Math.PI / 2, sd * 0.7); house.add(b); }
  // double pitched roof, deep overhanging eaves, stacked tile courses + cap tiles
  for (const sd of [-1, 1]) {
    const pitch = 0.52, L = 4.5;
    const slab = M(new RoundedBoxGeometry(L, 0.2, 8.0, 3, 0.07), sd > 0 ? tile : tile2, sd * 1.95, 4.45, 0); slab.rotation.z = -sd * pitch; house.add(slab);
    const under = M(new RoundedBoxGeometry(L - 0.1, 0.12, 7.7, 2, 0.04), woodDark, sd * 1.92, 4.33, 0); under.rotation.z = -sd * pitch; house.add(under);
    for (let i = 0; i < 17; i++) {
      const lz = -3.75 + i * 0.47;
      const cap = M(new THREE.CylinderGeometry(0.1, 0.1, L - 0.2, 8, 1), sd > 0 ? tile2 : tileCap, 0, 0, 0);
      cap.rotation.z = Math.PI / 2 - sd * pitch; cap.position.set(sd * 1.95, 4.58, lz); house.add(cap);
    }
    // eave-end drip tiles
    for (let i = 0; i < 17; i++) { const e = M(new RoundedBoxGeometry(0.14, 0.16, 0.34, 1, 0.04), tileCap, sd * (1.95 + Math.cos(pitch) * L * 0.5 + 0.05), 4.45 - Math.sin(pitch) * L * 0.5 - 0.08, -3.75 + i * 0.47); e.rotation.z = -sd * pitch; house.add(e); }
  }
  const ridgeBeam = M(new THREE.CylinderGeometry(0.17, 0.17, 8.1, 10), tileCap, 0, 5.28, 0); ridgeBeam.rotation.x = Math.PI / 2; house.add(ridgeBeam);
  for (const z of [-4.05, 4.05]) { const f = M(new THREE.SphereGeometry(0.26, 12, 8), tileCap, 0, 5.28, z); f.scale.set(1, 1.2, 0.8); house.add(f); const fin = M(new THREE.ConeGeometry(0.1, 0.45, 8), tileCap, 0, 5.62, z * 0.99); house.add(fin); }
  // gable end wall, triangular
  const gable = new THREE.Shape(); gable.moveTo(-2.4, 0); gable.lineTo(2.4, 0); gable.lineTo(0, 1.5); gable.closePath();
  for (const z of [-2.12, 2.12]) { const gm = M(new THREE.ExtrudeGeometry(gable, { depth: 0.06, bevelEnabled: false }), wall, 0, 3.2, z - 0.03); house.add(gm); }
  // chimney with cap
  const chim = M(new RoundedBoxGeometry(0.8, 2.2, 0.8, 2, 0.06), stoneM, -2.4, 5.2, -0.9); house.add(chim);
  house.add(M(new RoundedBoxGeometry(1.0, 0.18, 1.0, 2, 0.05), tileCap, -2.4, 6.4, -0.9));
  // veranda posts, beam, and a small pent roof above the engawa
  for (const x of [-3.2, 3.2]) house.add(M(new THREE.CylinderGeometry(0.09, 0.11, 2.5, 10, 1), wood, x, 1.95, 3.6));
  house.add(M(new RoundedBoxGeometry(6.6, 0.18, 0.24, 2, 0.05), wood, 0, 3.22, 3.6));
  const pent = M(new RoundedBoxGeometry(7.0, 0.14, 1.7, 2, 0.05), tile, 0, 3.58, 3.0); pent.rotation.x = 0.2; house.add(pent);
  // stone step up to the veranda
  for (let i = 0; i < 2; i++) house.add(M(new RoundedBoxGeometry(2.2 - i * 0.4, 0.2, 0.55, 2, 0.06), stoneM, 0.5, 0.2 + i * 0.2 - 0.0, 4.15 - i * 0.4));
  // zabuton-style geta stones are replaced by stepping stones further out
  const windowMats: THREE.MeshStandardMaterial[] = [];
  const paper = () => { const m = new THREE.MeshStandardMaterial({ color: "#f4e6c4", emissive: "#ffb85e", emissiveIntensity: 0.0, roughness: 0.9, transparent: true, opacity: 0.96 }); windowMats.push(m); return m; };
  // shoji: sliding paper screens in four bays; the centre-right bay is slid open
  const kumiko = (cx: number, w: number, h: number, y: number, z: number, nx: number, ny: number, withPaper: boolean) => {
    if (withPaper) house.add(M(new THREE.PlaneGeometry(w, h), paper(), cx, y, z));
    for (const sx of [-1, 1]) house.add(M(new RoundedBoxGeometry(0.07, h, 0.1, 1, 0.02), wood, cx + sx * (w / 2 - 0.035), y, z + 0.02));
    for (const sy of [-1, 1]) house.add(M(new RoundedBoxGeometry(w, 0.07, 0.1, 1, 0.02), wood, cx, y + sy * (h / 2 - 0.035), z + 0.02));
    for (let i = 1; i < nx; i++) house.add(M(new RoundedBoxGeometry(0.03, h, 0.05, 1, 0.01), wood, cx - w / 2 + (w * i) / nx, y, z + 0.03));
    for (let i = 1; i < ny; i++) house.add(M(new RoundedBoxGeometry(w, 0.03, 0.05, 1, 0.01), wood, cx, y - h / 2 + (h * i) / ny, z + 0.03));
  };
  const SH = 2.35, SY = 1.99;
  kumiko(-2.3, 1.4, SH, SY, 2.14, 3, 7, true);
  kumiko(2.3, 1.4, SH, SY, 2.14, 3, 7, true);
  kumiko(-1.55, 1.4, SH, SY, 2.0, 3, 7, true); // leaf slid back behind the left screen, leaving the middle open
  // daylight "interior" backdrop plane so the open bay glows at night
  // ---- interior (visible through the open bay and at the veranda edge) ----
  const tatami = mat("#bfc58f"), tatamiB = mat("#b3b982"), tatamiEdge = mat("#3e4a3a");
  house.add(M(new RoundedBoxGeometry(5.9, 0.1, 4.0, 2, 0.03), woodDark, 0, 0.72, 0));
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    const tx = -1.95 + c * 1.95, tz = -1.0 + r * 1.95;
    house.add(M(new RoundedBoxGeometry(1.85, 0.08, 1.85, 2, 0.02), (r + c) % 2 ? tatami : tatamiB, tx, 0.8, tz));
    house.add(M(new RoundedBoxGeometry(1.88, 0.03, 0.04, 1, 0.01), tatamiEdge, tx, 0.85, tz - 0.9)); house.add(M(new RoundedBoxGeometry(1.88, 0.03, 0.04, 1, 0.01), tatamiEdge, tx, 0.85, tz + 0.9));
  }
  // tokonoma alcove on the back wall: raised floor, hanging scroll, ikebana, post
  house.add(M(new RoundedBoxGeometry(2.0, 0.2, 0.75, 2, 0.04), mat("#8a6a4a"), -1.6, 0.92, -1.62));
  house.add(M(new RoundedBoxGeometry(0.2, 2.5, 0.2, 2, 0.04), mat("#4a3a2c"), -0.5, 1.95, -1.7)); // tokobashira
  house.add(M(new RoundedBoxGeometry(2.2, 0.12, 0.7, 2, 0.04), woodDark, -1.6, 2.95, -1.68)); // otoshigake
  const scrollPaper = mat("#efe3c6"), scrollSilk = mat("#6f7f6a");
  house.add(M(new RoundedBoxGeometry(0.62, 1.55, 0.03, 1, 0.01), scrollSilk, -1.6, 1.95, -1.93));
  house.add(M(new RoundedBoxGeometry(0.46, 1.1, 0.035, 1, 0.01), scrollPaper, -1.6, 2.02, -1.915));
  house.add(M(new RoundedBoxGeometry(0.1, 0.5, 0.04, 1, 0.01), mat("#2f3a35"), -1.6, 2.15, -1.9)); // ink stroke
  house.add(M(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 6), wood, -1.6, 2.76, -1.9).rotateZ(Math.PI / 2));
  house.add(M(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 6), wood, -1.6, 1.2, -1.9).rotateZ(Math.PI / 2));
  const vase = M(new THREE.CylinderGeometry(0.1, 0.07, 0.3, 14, 1), mat("#8e9a9a"), -2.1, 1.17, -1.62); house.add(vase);
  for (let i = 0; i < 4; i++) { const a2 = i * 0.9; house.add(M(new THREE.CylinderGeometry(0.012, 0.012, 0.5 + i * 0.1, 4), mat("#5a7048"), -2.1 + Math.sin(a2) * 0.07, 1.5 + i * 0.04, -1.62 + Math.cos(a2) * 0.05)); }
  house.add(M(new THREE.SphereGeometry(0.07, 8, 6), mat("#d9a3a0"), -2.1, 1.78, -1.62)); house.add(M(new THREE.SphereGeometry(0.06, 8, 6), mat("#e8d6b0"), -2.0, 1.7, -1.6));
  // chigaidana shelf on the right of the alcove
  house.add(M(new RoundedBoxGeometry(1.1, 0.07, 0.5, 1, 0.02), woodDark, 0.5, 1.5, -1.78)); house.add(M(new RoundedBoxGeometry(1.1, 0.07, 0.5, 1, 0.02), woodDark, 0.5, 2.15, -1.78));
  house.add(M(new RoundedBoxGeometry(0.07, 0.7, 0.5, 1, 0.02), woodDark, 0.0, 1.82, -1.78)); house.add(M(new RoundedBoxGeometry(0.4, 0.2, 0.3, 2, 0.04), mat("#a9a58f"), 0.7, 1.64, -1.78));
  // low table (chabudai) + zabuton + tea set
  house.add(M(new RoundedBoxGeometry(1.5, 0.08, 0.95, 2, 0.03), mat("#7a5a40"), 0.2, 1.25, 0.1));
  for (const [lx, lz] of [[-0.6, -0.35], [0.6, -0.35], [-0.6, 0.35], [0.6, 0.35]]) house.add(M(new RoundedBoxGeometry(0.1, 0.4, 0.1, 1, 0.03), mat("#6a4a34"), 0.2 + lx, 1.02, 0.1 + lz));
  for (const [zx, zz, c] of [[-0.9, 0.1, "#9a5a52"], [1.3, 0.1, "#7a8a6a"], [0.2, 1.0, "#9a5a52"]] as [number, number, string][]) { const zb = M(new RoundedBoxGeometry(0.62, 0.1, 0.62, 2, 0.04), mat(c), zx, 0.9, zz); house.add(zb); house.add(M(new THREE.SphereGeometry(0.035, 6, 5), mat("#e8d6b0"), zx, 0.96, zz)); }
  house.add(M(new THREE.CylinderGeometry(0.17, 0.2, 0.15, 14, 1), mat("#8e9a9a"), 0.0, 1.35, 0.1)); // teapot body
  house.add(M(new THREE.SphereGeometry(0.2, 12, 8), mat("#8e9a9a"), 0.0, 1.42, 0.1));
  for (const x of [0.4, 0.62]) house.add(M(new THREE.CylinderGeometry(0.05, 0.035, 0.06, 10), mat("#efe6cf"), x, 1.33, 0.2));
  // andon paper floor lamp (the interior light source)
  const andonMat = new THREE.MeshStandardMaterial({ color: "#f6e4b8", emissive: "#ffb457", emissiveIntensity: 0, roughness: 0.8 }); windowMats.push(andonMat);
  house.add(M(new RoundedBoxGeometry(0.4, 0.55, 0.4, 2, 0.05), andonMat, 2.2, 1.28, -1.1));
  for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) house.add(M(new RoundedBoxGeometry(0.04, 0.55, 0.04, 1, 0.01), wood, 2.2 + dx, 1.28, -1.1 + dz));
  house.add(M(new RoundedBoxGeometry(0.46, 0.05, 0.46, 1, 0.02), wood, 2.2, 1.58, -1.1)); house.add(M(new RoundedBoxGeometry(0.46, 0.05, 0.46, 1, 0.02), wood, 2.2, 0.98, -1.1));
  // pendant paper lantern over the table
  house.add(M(new THREE.CylinderGeometry(0.01, 0.01, 0.55, 4), woodDark, 0.2, 3.15, 0.1));
  const pend = M(new THREE.SphereGeometry(0.24, 14, 10), andonMat, 0.2, 2.78, 0.1); pend.scale.set(1, 1.15, 1); house.add(pend);
  // a folded futon and low shelf on the right wall
  house.add(M(new RoundedBoxGeometry(0.9, 0.34, 0.6, 3, 0.1), mat("#c7c3b6"), 2.4, 1.0, 1.1)); house.add(M(new RoundedBoxGeometry(0.92, 0.1, 0.62, 3, 0.04), mat("#8a9a9a"), 2.4, 1.2, 1.1));
  // engawa details: cushion, tea tray, hanging furin wind chime
  house.add(M(new RoundedBoxGeometry(0.55, 0.08, 0.55, 2, 0.03), mat("#7a8a6a"), -2.4, 0.84, 3.0));
  house.add(M(new RoundedBoxGeometry(0.6, 0.04, 0.4, 1, 0.02), woodDark, -1.1, 0.8, 3.1)); house.add(M(new THREE.CylinderGeometry(0.1, 0.07, 0.12, 10), mat("#8e9a9a"), -1.1, 0.88, 3.1));
  house.add(M(new THREE.CylinderGeometry(0.008, 0.008, 0.35, 4), woodDark, 2.2, 3.0, 3.5)); house.add(M(new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), mat("#9bb0b0"), 2.2, 2.74, 3.5)); house.add(M(new RoundedBoxGeometry(0.04, 0.22, 0.01, 1, 0.005), mat("#d9a3a0"), 2.2, 2.55, 3.5));
  // flower boxes under the end shoji (kept, in softer form)
  const pink = mat("#d9a3a0"), pinkB = mat("#e8c6b8"), leafBox = mat("#6f8a66"), creamF = mat("#efe6cf");
  for (const x of [-2.3, 2.3]) {
    house.add(M(new RoundedBoxGeometry(1.5, 0.22, 0.3, 2, 0.05), woodDark, x, 0.95, 3.2));
    for (let i = 0; i < 7; i++) { const fx = x - 0.62 + (i / 6) * 1.24; house.add(M(new THREE.SphereGeometry(0.1, 8, 6), leafBox, fx, 1.1, 3.2)); house.add(M(new THREE.SphereGeometry(0.065, 8, 6), [pink, pinkB, creamF][i % 3], fx, 1.22 + (i % 3) * 0.03, 3.22)); }
  }
  // hanging lanterns under the porch beam
  const lanternMat = new THREE.MeshStandardMaterial({ color: "#e8c898", emissive: "#ff9d4a", emissiveIntensity: 0, roughness: 0.6 });
  for (const x of [-2.2, 2.2]) {
    house.add(M(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 5), woodDark, x, 2.95, 3.5));
    const ln = M(new THREE.SphereGeometry(0.2, 14, 10), lanternMat, x, 2.62, 3.5); ln.scale.set(1, 1.25, 1); house.add(ln);
    house.add(M(new THREE.CylinderGeometry(0.1, 0.14, 0.05, 10), woodDark, x, 2.92, 3.5)); house.add(M(new THREE.CylinderGeometry(0.14, 0.1, 0.05, 10), woodDark, x, 2.3, 3.5));
  }
  // courtyard wall with tiled cap and a round moon-gate opening
  const wallH = 0.62;
  const yard = new THREE.Group();
  const bay = (cx: number, len: number, rotY = 0) => {
    const g = new THREE.Group();
    g.add(M(new RoundedBoxGeometry(len, wallH + 0.7, 0.38, 2, 0.05), wall, 0, wallH / 2 - 0.35, 0));
    g.add(M(new RoundedBoxGeometry(len + 0.1, 0.3, 0.44, 2, 0.04), stoneD, 0, -0.2, 0));
    g.add(M(new RoundedBoxGeometry(len + 0.22, 0.16, 0.5, 2, 0.05), tileCap, 0, wallH + 0.06, 0));
    for (let i = 0; i < Math.floor(len / 0.34); i++) g.add(M(new RoundedBoxGeometry(0.28, 0.1, 0.5, 1, 0.03), tile, -len / 2 + 0.2 + i * 0.34, wallH + 0.2, 0));
    g.position.x = cx; g.rotation.y = rotY; return g;
  };
  yard.add(bay(3.4, 3.0)); yard.position.set(0, -0.35, 6.1);
  // gate posts with caps around the opening
  for (const x of [-0.8, 0.8]) { const p = M(new RoundedBoxGeometry(0.34, 2.0, 0.42, 2, 0.05), stoneM, x, 0.35, 0); const c = M(new RoundedBoxGeometry(0.5, 0.14, 0.56, 2, 0.05), tileCap, x, 1.36, 0); yard.add(p, c); }
  const lintel = M(new RoundedBoxGeometry(2.0, 0.16, 0.34, 2, 0.05), stoneM, 0, 1.2, 0); yard.add(lintel);
  // side wall running back along the right
  const sideWall = bay(0, 5.6, Math.PI / 2); sideWall.position.set(4.9, 0, -2.9); yard.add(sideWall);
  house.add(yard);
  // stepping stones from gate to porch
  for (let i = 0; i < 5; i++) house.add(M(new THREE.CylinderGeometry(0.3 - i * 0.015, 0.34 - i * 0.015, 0.1, 10), stoneM, 0.5 + (i % 2 ? 0.14 : -0.14), 0.06, 5.0 + i * 0.4));
  // potted shrubs by the door
  for (const x of [-3.4, 3.4]) { house.add(M(new THREE.CylinderGeometry(0.22, 0.17, 0.3, 10), mat("#a56f55"), x, 0.2, 4.0)); const b = M(new THREE.IcosahedronGeometry(0.3, 2), leafBox, x, 0.55, 4.0); b.scale.y = 0.9; house.add(b); }
  house.position.set(8.2, 0.55, -4.2); house.rotation.y = -0.38;
  root.add(house);
  const roomLight = new THREE.PointLight("#ffbb66", 0, 7, 1.6); roomLight.position.set(0.3, 2.5, 0.4); house.add(roomLight);
  const windowLight = new THREE.PointLight("#ffb865", 0, 8, 2);
  windowLight.position.set(8.0 - 1.0, 2.3, -2.0); root.add(windowLight);

  // trees: trunk + soft canopy blobs, branches hanging in from above
  const treeGroups: THREE.Group[] = [];
  const leafA = mat("#6f8a66", 0.95), leafB = mat("#869b79", 0.95), leafC = mat("#5f7a5c", 0.95);
  leafMats.push(leafA, leafB, leafC);
  const trunkMat = mat("#5d5148", 0.95);
  const leafD = mat("#97ab86", 0.95), leafE = mat("#52704f", 0.95);
  leafMats.push(leafD, leafE);
  const pool = [leafE, leafC, leafA, leafB, leafD];
  pool.forEach((m) => { m.vertexColors = true; });
  const clump = (r: number, sd: number, mt: Mat, x: number, y: number, z: number) => {
    let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(r, 3);
    g.deleteAttribute("uv"); g.deleteAttribute("normal");
    g = mergeVertices(g);
    const p = g.attributes.position as THREE.BufferAttribute;
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
      const n = Math.sin(vx * 2.6 + sd) * 0.5 + Math.sin(vy * 3.3 + vz * 2.9 + sd * 1.7) * 0.35 + Math.sin(vz * 4.1 - vx * 1.9 + sd * 0.6) * 0.25;
      const k = 1 + n * 0.14;
      p.setXYZ(i, vx * k * 1.08, vy * k * 0.8, vz * k);
      const sh = 0.78 + 0.22 * Math.min(1, Math.max(0, (vy / r + 1) / 2));
      c.set([sh, sh, sh], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    g.computeVertexNormals();
    return M(g, mt, x, y, z);
  };
  const limb = (g: THREE.Group, from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number) => {
    const d = to.clone().sub(from), len = d.length();
    const m = M(new THREE.CylinderGeometry(r1, r0, len, 8, 1), trunkMat, 0, 0, 0);
    m.position.copy(from).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    g.add(m);
  };
  const foliage = (g: THREE.Group, cx: number, cy: number, cz: number, R: number, n: number) => {
    for (let j = 0; j < n; j++) {
      const a = rnd() * 6.283, h = rnd(), rr = R * (0.3 + rnd() * 0.6), cr = R * (0.42 + rnd() * 0.32);
      g.add(clump(cr, rnd() * 10, pool[Math.min(4, Math.floor(h * 3 + rnd() * 2))], cx + Math.cos(a) * rr, cy + (h - 0.45) * R * 0.9, cz + Math.sin(a) * rr * 0.85));
    }
  };
  const tree = (x: number, z: number, s: number) => {
    const g = new THREE.Group();
    const lean = (rnd() - 0.5) * 0.5;
    g.add(M(new THREE.CylinderGeometry(0.3 * s, 0.6 * s, 0.8 * s, 12, 1), trunkMat, 0, 0.3 * s, 0));
    const p0 = new THREE.Vector3(0, 0.5 * s, 0), p1 = new THREE.Vector3(lean * s, 2.0 * s, 0.1 * s), p2 = new THREE.Vector3(lean * 1.5 * s, 3.4 * s, 0);
    limb(g, p0, p1, 0.3 * s, 0.24 * s); limb(g, p1, p2, 0.24 * s, 0.17 * s);
    const hubs = [{ x: p2.x + 0.2 * s, y: 4.5 * s, z: 0, r: 1.5 * s }, { x: p2.x - 1.4 * s, y: 3.7 * s, z: 0.5 * s, r: 1.15 * s }, { x: p2.x + 1.5 * s, y: 3.8 * s, z: -0.4 * s, r: 1.2 * s }];
    hubs.forEach((h, k) => {
      if (k > 0) limb(g, new THREE.Vector3(p2.x, 2.9 * s, 0), new THREE.Vector3(h.x * 0.9 + p2.x * 0.1, h.y - 0.6 * s, h.z * 0.8), 0.11 * s, 0.06 * s);
      foliage(g, h.x, h.y, h.z, h.r, 8);
    });
    g.rotation.y = rnd() * 6;
    g.position.set(x, groundY(x, z) - 0.1, z); root.add(g); treeGroups.push(g);
  };
  tree(-9, -6, 1.6); tree(-14, -14, 2.0); tree(-6.5, -17, 1.7); tree(14, -14, 2.2); tree(10.5, -9.5, 1.3); tree(-11, 3, 1.4); tree(15, 8, 1.5);
  // bank tree whose bough reaches out over the water (attached to its trunk, not floating)
  {
    const g = new THREE.Group();
    const P = [[0, 0.3, 0], [0.5, 1.2, 0.1], [1.6, 1.9, 0.3], [3.2, 2.3, 0.4], [4.8, 2.3, 0.2], [6.0, 2.0, 0]].map(([a, b, c]) => new THREE.Vector3(a, b, c));
    const R = [0.44, 0.32, 0.23, 0.16, 0.1, 0.05];
    g.add(M(new THREE.CylinderGeometry(0.38, 0.7, 0.8, 12, 1), trunkMat, 0, 0.1, 0));
    for (let i = 0; i < 5; i++) limb(g, P[i], P[i + 1], R[i], R[i + 1]);
    limb(g, P[1], new THREE.Vector3(-0.8, 3.2, -0.2), 0.2, 0.08);
    limb(g, P[3], new THREE.Vector3(3.9, 3.3, -0.4), 0.08, 0.03);
    for (const [hx, hy, hz, hr, n] of [[0.2, 3.5, 0, 1.5, 9], [1.8, 3.1, 0.4, 1.2, 7], [3.3, 2.8, 0.5, 0.95, 6], [4.8, 2.6, 0.2, 0.8, 5], [5.9, 2.3, 0.1, 0.55, 4]]) foliage(g, hx, hy, hz, hr, n);
    g.scale.setScalar(0.72); g.position.set(-8.6, groundY(-8.6, 4) - 0.12, 4); g.rotation.y = 0.12;
    root.add(g); treeGroups.push(g);
  }

  return { root, rocks, roomLight, windowLight, windowMats, leafMats, treeGroups, lanternMat };
}
