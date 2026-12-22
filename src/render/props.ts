/** 街の造形(建物・樹木・車・路上の小物)。すべて Batch へ積む */
import * as THREE from 'three';
import { baseHeight, type Stage } from '../core/stages.ts';
import { Batch } from './batch.ts';
import type { KindName } from './materials.ts';
import { signUv } from './textures.ts';

export type Rnd = () => number;
export const pickFrom = <T>(rnd: Rnd, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;

const TAU = Math.PI * 2;
const AWNINGS = ['#a81e22', '#1f5c4a', '#1f3f6e', '#c9761d', '#2b2b30'];
const TRIM = '#e8e0cf';
const IRON = '#23262b';

const shared = <T extends THREE.BufferGeometry>(make: () => T): (() => T) => {
  let g: T | null = null;
  return () => (g ??= make());
};
const cylinder = shared(() => new THREE.CylinderGeometry(0.5, 0.5, 1, 14));
const sphere = shared(() => new THREE.IcosahedronGeometry(1, 1));
const wheelTorus = shared(() => new THREE.TorusGeometry(0.29, 0.11, 8, 18).rotateY(Math.PI / 2));

export const disc = (b: Batch, x: number, y: number, z: number, r: number, h: number, color: string, name: KindName, rx = 0, rz = 0) =>
  b.put(cylinder(), color, name, { x, y, z, rx, rz, sx: r * 2, sy: h, sz: r * 2 });

/** 看板アトラスの i 番目を貼った板 */
export function signPlane(b: Batch, i: number, w: number, h: number, x: number, y: number, z: number, ry: number): void {
  const g = new THREE.PlaneGeometry(w, h);
  const [u0, v0, u1, v1] = signUv(i);
  const uv = g.getAttribute('uv');
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) ? u1 : u0, uv.getY(k) ? v1 : v0);
  b.put(g, '#ffffff', 'sign', { x, y, z, ry });
  g.dispose();
}

// ---- 建物 ----

const FACADES: ReadonlyArray<{ name: KindName; colors: readonly string[] }> = [
  { name: 'brick', colors: ['#a5533c', '#8a3f30', '#b86a45', '#6f4438', '#c08a62'] },
  { name: 'brick', colors: ['#9c4a37', '#7d5a4a'] },
  { name: 'plaster', colors: ['#d9c49a', '#b7bfa8', '#c99c7f', '#93a5b3', '#e4dccb', '#c4ab5e', '#b98476'] },
  { name: 'stone', colors: ['#c8bda8', '#a59d92', '#b7a58d'] },
];

export interface Block {
  side: number;
  /** 建物が占める区間 */
  s0: number;
  s1: number;
}

export function building(b: Batch, stage: Stage, block: Block, rnd: Rnd, shop: number): void {
  const { side, s0, s1 } = block;
  const mid = (s0 + s1) / 2;
  const w = s1 - s0 - 0.08;
  const y0 = baseHeight(stage, s0);
  const y1 = baseHeight(stage, s1);
  const low = Math.min(y0, y1);
  const high = Math.max(y0, y1);
  const floor = baseHeight(stage, mid);
  const top = high + 6.2 + rnd() * 4.4;
  const facade = pickFrom(rnd, FACADES);
  const color = pickFrom(rnd, facade.colors);
  const face = side * 8.9;
  /** 壁面から通り側へ d だけ出た x */
  const out = (d: number) => face - side * d;
  const ry = -side * (Math.PI / 2);

  b.box(4, top - low + 1, w, side * 10.9, (top + low - 1) / 2, -mid, color, facade.name);
  // 腰壁(坂の段差を埋める石積み)
  b.box(0.16, floor - low + 1.5, w, out(0.04), (floor + 0.5 + low - 1) / 2, -mid, '#8f877a', 'stone');

  // ---- 1階の店舗 ----
  const groundColor = pickFrom(rnd, ['#4a2f22', '#1e3a34', '#243349', '#7a2a22', '#3a3a3f', '#cfc4ae']);
  const groundKind: KindName = rnd() < 0.3 ? 'stone' : 'paint';
  b.box(0.14, 0.55, w, out(0.08), floor + 3.02, -mid, groundColor, groundKind);
  for (const t of [-0.5, -0.08, 0.5]) b.box(0.22, 2.9, 0.26, out(0.09), floor + 1.35, -(mid + t * (w - 0.3)), groundColor, groundKind);
  // 大きなショーウィンドウ
  const winW = w * 0.56 - 0.35;
  const winS = mid - w * 0.5 + 0.25 + winW / 2;
  b.box(0.06, 1.95, winW, out(0.04), floor + 1.62, -winS, '#ffffff', 'shop');
  b.box(0.2, 0.5, winW + 0.12, out(0.08), floor + 0.4, -winS, groundColor, groundKind);
  for (const y of [0.66, 2.6]) b.box(0.13, 0.07, winW + 0.1, out(0.08), floor + y, -winS, '#1c1d20', 'metal');
  for (let i = 0; i <= 3; i++) b.box(0.12, 1.95, 0.06, out(0.08), floor + 1.62, -(winS - winW / 2 + (winW * i) / 3), '#1c1d20', 'metal');
  // 扉
  const doorS = mid + w * 0.22;
  b.box(0.08, 2.45, 1.15, out(0.05), floor + 1.2, -doorS, '#5b3a24', 'wood');
  b.box(0.1, 1.5, 0.8, out(0.07), floor + 1.45, -doorS, '#ffffff', 'shop');
  b.box(0.09, 0.05, 0.3, out(0.14), floor + 1.1, -(doorS - 0.3), '#d9b25a', 'chrome');
  b.box(0.55, 0.14, 1.4, out(0.25), floor + 0.03, -doorS, '#9b948a', 'concrete');
  // 看板
  const signW = Math.min(w * 0.82, 4.6);
  b.box(0.1, signW / 4 + 0.14, signW + 0.14, out(0.16), floor + 3.05, -mid, '#16161a', 'metal');
  signPlane(b, shop, signW, signW / 4, out(0.22), floor + 3.05, -mid, ry);
  // 突き出し看板(走ってくる方向から読める)
  if (rnd() < 0.55) {
    const bx = out(0.95);
    const bz = -(s0 + 0.5);
    b.box(1.55, 0.46, 0.09, bx, floor + 3.95, bz, '#17181c', 'metal');
    signPlane(b, shop, 1.48, 0.38, bx, floor + 3.95, bz + 0.052, 0);
    b.tube([out(0.05), floor + 4.3, bz], [bx, floor + 4.2, bz], 0.02, IRON, 'metal', 5);
  }
  // オーニング
  if (rnd() < 0.62) {
    const color1 = pickFrom(rnd, AWNINGS);
    const stripes = Math.max(5, Math.floor(winW / 0.5));
    const sw = (winW + 0.3) / stripes;
    for (let k = 0; k < stripes; k++) {
      const z = -(winS - (winW + 0.3) / 2 + (k + 0.5) * sw);
      const tint = k % 2 ? '#e6dfcd' : color1;
      b.box(0.72, 0.05, sw, out(0.38), floor + 2.64, z, tint, 'fabric', 0, 0, side * 0.36);
      b.box(0.04, 0.22, sw * 0.94, out(0.71), floor + 2.42, z, tint, 'fabric');
    }
    for (const t of [-0.5, 0.5]) b.tube([out(0.1), floor + 2.15, -(winS + t * winW)], [out(0.68), floor + 2.5, -(winS + t * winW)], 0.018, IRON, 'metal', 5);
  }

  // ---- 2階より上 ----
  const cols = Math.max(2, Math.floor(w / 2.1));
  const shutters = rnd() < 0.35 ? pickFrom(rnd, ['#2f4d3c', '#3d5a7a', '#6b3326', '#4b4b52']) : null;
  for (let level = high + 4.45; level < top - 0.85; level += 2.45) {
    const balcony = rnd() < 0.32;
    for (let c = 0; c < cols; c++) {
      const z = -(s0 + ((c + 0.5) * w) / cols);
      b.box(0.1, 1.48, 1.02, out(0.02), level, z, TRIM, 'plaster');
      b.box(0.12, 1.26, 0.82, out(0.03), level, z, '#1b2a38', 'glass');
      b.box(0.14, 1.26, 0.045, out(0.035), level, z, TRIM);
      b.box(0.14, 0.045, 0.82, out(0.035), level + 0.18, z, TRIM);
      if (rnd() < 0.35) b.box(0.13, 0.55 + rnd() * 0.5, 0.34, out(0.031), level + 0.3, z + (rnd() < 0.5 ? 0.2 : -0.2), pickFrom(rnd, ['#d8cdb4', '#9d3b33', '#53708c']), 'fabric');
      b.box(0.3, 0.12, 1.16, out(0.1), level - 0.8, z, '#b7ad9b', 'stone');
      b.box(0.2, 0.16, 1.14, out(0.07), level + 0.82, z, '#a89d89', 'stone');
      if (shutters) for (const dz of [-0.68, 0.68]) b.box(0.08, 1.4, 0.3, out(0.07), level, z + dz, shutters, 'wood');
      else if (!balcony && rnd() < 0.16) {
        // エアコン室外機
        b.box(0.36, 0.46, 0.72, out(0.2), level - 1.12, z, '#cfd2d0', 'metal');
        disc(b, out(0.39), level - 1.12, z - 0.12, 0.17, 0.02, '#34373c', 'metal', 0, Math.PI / 2);
        for (let k = -2; k <= 2; k++) b.box(0.02, 0.012, 0.34, out(0.405), level - 1.12 + k * 0.06, z - 0.12, '#9fa3a6', 'metal');
      }
    }
    if (balcony) {
      const bw = w * 0.86;
      b.box(0.75, 0.12, bw, out(0.38), level - 0.82, -mid, '#8d867a', 'concrete');
      b.box(0.05, 0.05, bw, out(0.72), level - 0.04, -mid, IRON, 'metal');
      for (let k = 0; k <= bw / 0.24; k++) b.box(0.025, 0.76, 0.025, out(0.72), level - 0.4, -(mid - bw / 2 + k * 0.24), IRON, 'metal');
      for (const t of [-0.5, 0.5]) b.box(0.72, 0.05, 0.05, out(0.37), level - 0.04, -(mid + t * bw), IRON, 'metal');
    }
  }
  // 軒の蛇腹とパラペット
  b.box(0.28, 0.16, w, out(0.1), top - 0.28, -mid, '#b5aa96', 'stone');
  b.box(0.42, 0.12, w + 0.06, out(0.14), top - 0.12, -mid, '#cbc0ab', 'stone');
  b.box(0.3, 0.45, w, out(-0.05), top + 0.2, -mid, color, facade.name);
  b.box(0.42, 0.08, w + 0.04, out(-0.05), top + 0.46, -mid, '#8c857a', 'concrete');
  // 雨どい
  const pipeZ = -(s1 - 0.2);
  b.tube([out(0.12), top - 0.3, pipeZ], [out(0.12), floor + 0.25, pipeZ], 0.055, '#5e6469', 'metal', 7);
  b.tube([out(0.12), floor + 0.25, pipeZ], [out(0.34), floor + 0.06, pipeZ], 0.055, '#5e6469', 'metal', 7);
  // 屋上
  if (rnd() < 0.35) {
    const x = side * 10.2;
    const z = -(mid + (rnd() - 0.5) * w * 0.4);
    disc(b, x, top + 1.55, z, 0.75, 1.3, '#6d4b33', 'wood');
    disc(b, x, top + 2.32, z, 0.82, 0.24, '#55585c', 'metal');
    for (const dx of [-0.45, 0.45]) for (const dz of [-0.45, 0.45]) b.box(0.07, 0.95, 0.07, x + dx, top + 0.45, z + dz, IRON, 'metal');
  } else {
    b.box(0.8, 0.55, 0.8, side * 10, top + 0.3, -(mid + (rnd() - 0.5) * w * 0.4), '#9a9d9f', 'metal');
    b.tube([side * 9.4, top, -(s0 + 0.6)], [side * 9.4, top + 1.3 + rnd(), -(s0 + 0.6)], 0.025, '#3b3e43', 'metal', 5);
  }
}

// ---- 樹木 ----

/** 曲がった幹と暗い葉の芯。葉のカードの位置と色は leaves へ積む */
export function tree(b: Batch, x: number, y: number, z: number, rnd: Rnd, leaves: THREE.Matrix4[], tints: THREE.Color[]): void {
  b.box(1.1, 0.05, 1.1, x, y + 0.045, z, '#2a1f17', 'paint');
  for (const t of [-0.58, 0.58]) {
    b.box(1.26, 0.09, 0.1, x, y + 0.06, z + t, '#77726a', 'concrete');
    b.box(0.1, 0.09, 1.06, x + t, y + 0.06, z, '#77726a', 'concrete');
  }
  const lean = (rnd() - 0.5) * 0.7;
  const height = 2.6 + rnd() * 0.7;
  const at = (t: number): [number, number, number] => [x + Math.sin(t * 2.6) * lean * 0.55, y + t * height, z + Math.sin(t * 3.4 + 1) * 0.16 * t];
  for (let i = 0; i < 5; i++) b.tube(at(i / 5), at((i + 1) / 5), 0.19 - i * 0.022, '#ffffff', 'bark', 8, 0.19 - (i + 1) * 0.022);
  const crown = at(1);
  const clumps: Array<[number, number, number, number]> = [[crown[0], crown[1] + 0.85, crown[2], 0.95]];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + rnd();
    const r = 0.7 + rnd() * 0.45;
    const cx = crown[0] + Math.cos(a) * r;
    const cz = crown[2] + Math.sin(a) * r;
    const cy = crown[1] + 0.25 + rnd() * 1.1;
    b.tube(at(0.72 + rnd() * 0.25), [cx, cy, cz], 0.07, '#ffffff', 'bark', 5, 0.02);
    clumps.push([cx, cy, cz, 0.6 + rnd() * 0.28]);
  }
  const dummy = new THREE.Object3D();
  for (const [cx, cy, cz, r] of clumps) {
    b.put(sphere(), pickFrom(rnd, ['#1d3418', '#243d1a', '#18301c']), 'cloth', { x: cx, y: cy, z: cz, ry: rnd() * 3, sx: r * 0.46, sy: r * 0.38, sz: r * 0.46 });
    for (let k = 0; k < 24; k++) {
      const theta = rnd() * TAU;
      const u = rnd() * 2 - 1;
      const q = Math.sqrt(1 - u * u);
      const dist = r * (0.42 + rnd() * 0.58);
      dummy.position.set(cx + Math.cos(theta) * q * dist, cy + u * dist * 0.82, cz + Math.sin(theta) * q * dist);
      dummy.rotation.set((rnd() - 0.5) * 1.8, rnd() * TAU, (rnd() - 0.5) * 1.2);
      dummy.scale.setScalar(r * (0.75 + rnd() * 0.45));
      dummy.updateMatrix();
      leaves.push(dummy.matrix.clone());
      // 上の葉ほど日が当たって明るい
      tints.push(new THREE.Color().setHSL(0.23 + rnd() * 0.08, 0.25 + rnd() * 0.2, 0.22 + Math.max(0, u) * 0.24 + rnd() * 0.08));
    }
  }
}

// ---- 路上の小物 ----

export function dumpster(b: Batch, x: number, y: number, z: number, side: number, rnd: Rnd): void {
  const green = pickFrom(rnd, ['#2c5a34', '#28503f', '#3a6130']);
  b.box(1.0, 1.0, 1.9, x, y + 0.72, z, green, 'scuffed');
  b.box(1.1, 0.1, 1.98, x, y + 1.24, z, '#1f3f27', 'metal');
  for (const dz of [-0.48, 0.48]) b.box(1.06, 0.07, 0.92, x - side * 0.02, y + 1.34, z + dz, '#1d1f22', 'rubber', 0, 0, side * 0.1);
  for (let k = -0.75; k <= 0.76; k += 0.375) b.box(0.05, 0.78, 0.07, x - side * 0.52, y + 0.7, z + k, green, 'metal');
  b.box(0.06, 0.09, 2.05, x - side * 0.55, y + 1.08, z, '#15291b', 'metal');
  for (const dx of [-0.35, 0.35]) for (const dz of [-0.7, 0.7]) disc(b, x + dx, y + 0.13, z + dz, 0.13, 0.1, '#141416', 'rubber', 0, Math.PI / 2);
  for (let i = 0; i < 3; i++) trashBag(b, x - side * (0.1 + rnd() * 0.5), y, z + 1.3 + rnd() * 0.6, rnd);
}

export function trashBag(b: Batch, x: number, y: number, z: number, rnd: Rnd): void {
  const r = 0.26 + rnd() * 0.14;
  b.put(sphere(), '#17181b', 'leather', { x, y: y + r * 0.72, z, ry: rnd() * 3, sx: r, sy: r * 0.85, sz: r });
  b.tube([x, y + r * 1.4, z], [x + 0.05, y + r * 1.85, z], 0.07, '#17181b', 'leather', 6, 0.02);
}

export function bollard(b: Batch, x: number, y: number, z: number): void {
  disc(b, x, y + 0.42, z, 0.09, 0.84, '#18191c', 'metal');
  for (const h of [0.5, 0.7]) disc(b, x, y + h, z, 0.096, 0.1, '#f2b705', 'gloss');
  b.put(sphere(), '#f2b705', 'gloss', { x, y: y + 0.85, z, sx: 0.095, sy: 0.07, sz: 0.095 });
}

export function hydrant(b: Batch, x: number, y: number, z: number): void {
  disc(b, x, y + 0.04, z, 0.2, 0.08, '#8e1b14', 'gloss');
  disc(b, x, y + 0.34, z, 0.13, 0.56, '#c4261b', 'gloss');
  disc(b, x, y + 0.63, z, 0.17, 0.07, '#8e1b14', 'gloss');
  b.put(sphere(), '#c4261b', 'gloss', { x, y: y + 0.66, z, sx: 0.13, sy: 0.14, sz: 0.13 });
  disc(b, x, y + 0.82, z, 0.035, 0.08, '#d8c27a', 'chrome');
  disc(b, x, y + 0.42, z, 0.065, 0.42, '#c4261b', 'gloss', 0, Math.PI / 2);
  disc(b, x, y + 0.4, z, 0.085, 0.32, '#a01f16', 'gloss', Math.PI / 2);
}

export function newsBox(b: Batch, x: number, y: number, z: number, side: number, color: string): void {
  b.box(0.45, 0.7, 0.5, x, y + 0.72, z, color, 'gloss');
  b.box(0.02, 0.36, 0.38, x - side * 0.235, y + 0.8, z, '#1d2b3a', 'glass');
  for (const dz of [-0.16, 0.16]) b.box(0.07, 0.38, 0.07, x, y + 0.19, z + dz, IRON, 'metal');
}

export function streetLamp(b: Batch, x: number, y: number, z: number, side: number): void {
  disc(b, x, y + 0.25, z, 0.14, 0.5, '#1d262b', 'metal');
  b.tube([x, y + 0.4, z], [x, y + 3.9, z], 0.08, '#24313a', 'metal', 8, 0.055);
  b.tube([x, y + 3.85, z], [x - side * 0.3, y + 4.18, z], 0.045, '#24313a', 'metal');
  b.tube([x - side * 0.3, y + 4.18, z], [x - side * 0.75, y + 4.12, z], 0.035, '#24313a', 'metal');
  disc(b, x - side * 0.82, y + 4.05, z, 0.19, 0.14, '#1d262b', 'metal');
  disc(b, x - side * 0.82, y + 3.95, z, 0.13, 0.07, '#ffe7b0', 'lamp');
}

/** 電柱と、次の電柱へ垂れ下がる電線 */
export function utilityPoles(b: Batch, stage: Stage, x: number, from: number, to: number, gap: number): void {
  for (let s = from; s < to; s += gap) {
    const y = baseHeight(stage, s);
    b.tube([x, y - 0.2, -s], [x, y + 8.6, -s], 0.15, '#7a5a40', 'bark', 8, 0.1);
    for (const h of [8.2, 7.6]) b.box(1.5, 0.11, 0.11, x, y + h, -s, '#4b3526', 'wood');
    for (const dx of [-0.66, -0.3, 0.3, 0.66]) disc(b, x + dx, y + 8.32, -s, 0.04, 0.12, '#3b6a70', 'gloss');
    disc(b, x + Math.sign(-x) * 0.26, y + 6.6, -s, 0.24, 0.75, '#8a9095', 'metal');
    const next = Math.min(to, s + gap);
    const y2 = baseHeight(stage, next);
    for (const [dx, h] of [[-0.66, 8.34], [-0.3, 8.34], [0.3, 7.74], [0.66, 7.74]] as const) {
      let prev: [number, number, number] = [x + dx, y + h, -s];
      for (let i = 1; i <= 8; i++) {
        const t = i / 8;
        const point: [number, number, number] = [x + dx, y + (y2 - y) * t + h - Math.sin(t * Math.PI) * 0.55, -(s + (next - s) * t)];
        b.tube(prev, point, 0.012, '#101114', 'rubber', 3);
        prev = point;
      }
    }
  }
}

// ---- 駐車車両 ----

type CarStyle = 'sedan' | 'hatch' | 'wagon' | 'van';

/** 側面の輪郭(前が負)を幅方向へ押し出す */
function extrudeSide(b: Batch, points: ReadonlyArray<readonly [number, number]>, width: number, color: string, name: KindName, x: number, y: number, z: number, arches = false): void {
  const shape = new THREE.Shape();
  shape.moveTo(points[0]![0], points[0]![1]);
  for (const [u, v] of points.slice(1)) shape.lineTo(u, v);
  if (arches) {
    // 下端を後ろから前へたどり、タイヤの分だけ切り欠く
    for (const axle of [1.34, -1.34]) {
      shape.lineTo(axle + 0.5, 0.34);
      shape.absarc(axle, 0.38, 0.5, -0.08, Math.PI + 0.08, false);
      shape.lineTo(axle - 0.5, 0.34);
    }
  }
  shape.closePath();
  const bevel = 0.055;
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 10 });
  g.rotateY(-Math.PI / 2);
  g.translate((width - bevel * 2) / 2, 0, 0);
  b.put(g, color, name, { x, y, z });
  g.dispose();
}

const CABINS: Record<CarStyle, { body: Array<[number, number]>; glass: Array<[number, number]>; pillars: number[] }> = {
  sedan: {
    body: [[-0.95, 0.9], [-0.35, 1.48], [0.9, 1.5], [1.45, 0.95]],
    glass: [[-0.76, 0.98], [-0.32, 1.39], [0.86, 1.41], [1.24, 0.99]],
    pillars: [0.22],
  },
  hatch: {
    body: [[-0.95, 0.9], [-0.35, 1.52], [1.45, 1.52], [2.02, 0.95]],
    glass: [[-0.76, 0.98], [-0.32, 1.42], [1.4, 1.42], [1.82, 0.99]],
    pillars: [0.3, 1.18],
  },
  wagon: {
    body: [[-0.98, 0.9], [-0.4, 1.56], [1.92, 1.56], [2.04, 0.95]],
    glass: [[-0.79, 0.98], [-0.37, 1.45], [1.82, 1.45], [1.92, 0.99]],
    pillars: [0.2, 1.1],
  },
  van: {
    body: [[-1.5, 0.95], [-1.12, 1.64], [2.02, 1.64], [2.07, 0.95]],
    glass: [[-1.34, 1.03], [-1.06, 1.52], [0.05, 1.52], [0.05, 1.03]],
    pillars: [-0.58],
  },
};

export function parkedCar(b: Batch, x: number, y: number, z: number, color: string, style: CarStyle): void {
  extrudeSide(b, [[-2.1, 0.34], [-2.14, 0.68], [-1.96, 0.85], [-0.95, 1.0], [1.45, 1.02], [2.06, 0.97], [2.14, 0.7], [2.1, 0.34]], 1.98, color, 'gloss', x, y, z, true);
  const cabin = CABINS[style];
  extrudeSide(b, cabin.body, 1.8, color, 'gloss', x, y, z);
  extrudeSide(b, cabin.glass, 1.83, '#16222e', 'glass', x, y, z);
  for (const u of cabin.pillars) b.box(1.845, 0.55, 0.09, x, y + 1.22, z + u, color, 'gloss');
  // フロントとリアのガラス
  const [a, c, d, e] = cabin.body as [[number, number], [number, number], [number, number], [number, number]];
  for (const [p, q, side] of [[a, c, -1], [e, d, 1]] as const) {
    const du = q[0] - p[0];
    const dv = q[1] - p[1];
    const len = Math.hypot(du, dv);
    // 面の外側へ少し浮かせて貼る
    const lift = (side * 0.012) / len;
    b.box(1.6, 0.012, len * 0.74, x, y + (p[1] + q[1]) / 2 - du * lift, z + (p[0] + q[0]) / 2 + dv * lift, '#1b2a38', 'glass', -Math.atan2(dv, du));
  }
  for (const dx of [-0.88, 0.88]) {
    for (const u of [-1.34, 1.34]) {
      b.put(wheelTorus(), '#141416', 'rubber', { x: x + dx, y: y + 0.4, z: z + u });
      disc(b, x + dx * 1.02, y + 0.4, z + u, 0.21, 0.2, '#bfc5cc', 'chrome', 0, Math.PI / 2);
      for (let k = 0; k < 3; k++) b.box(0.02, 0.34, 0.05, x + dx * 1.14, y + 0.4, z + u, '#6d737b', 'metal', (k * Math.PI) / 3);
      disc(b, x + dx * 1.16, y + 0.4, z + u, 0.05, 0.03, '#e3e7ec', 'chrome', 0, Math.PI / 2);
    }
    // ドアの分割線と取っ手、ミラー
    for (const u of [-0.62, 0.18, 1.02]) b.box(0.012, 0.5, 0.018, x + dx * 1.128, y + 0.74, z + u, '#121316', 'rubber');
    for (const u of [-0.02, 0.84]) b.box(0.03, 0.035, 0.18, x + dx * 1.13, y + 0.87, z + u, '#d8dde3', 'chrome');
    b.box(0.05, 0.09, 2.2, x + dx * 1.118, y + 0.45, z, '#232428', 'rubber');
    b.box(0.2, 0.13, 0.11, x + dx * 1.22, y + 1.08, z + cabin.glass[0][0] + 0.06, color, 'gloss');
  }
  for (const end of [-1, 1]) {
    b.box(1.96, 0.2, 0.14, x, y + 0.46, z + end * 2.12, '#2a2c31', 'metal');
    b.box(0.46, 0.14, 0.015, x, y + 0.6, z + end * 2.2, '#e9e6da');
    b.box(0.34, 0.05, 0.017, x, y + 0.6, z + end * 2.202, '#20345e');
    for (const dx of [-0.68, 0.68]) b.box(0.36, 0.16, 0.05, x + dx, y + 0.76, z + end * 2.13, end < 0 ? '#fff0c2' : '#e0261b', end < 0 ? 'lamp' : 'tail');
  }
  b.box(0.8, 0.2, 0.04, x, y + 0.72, z - 2.13, '#111215', 'metal');
  for (let k = -1; k <= 1; k++) b.box(0.76, 0.02, 0.02, x, y + 0.72 + k * 0.055, z - 2.155, '#cfd4da', 'chrome');
}
