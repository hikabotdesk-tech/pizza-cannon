/** Stage 2「神社の参道石段」: 境内・大鳥居・千本鳥居・杉並木・茶屋・社務所・神主さん */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HOUSE_FRONT, ROAD_HALF, baseHeight, type Obstacle } from '../core/stages.ts';
import type { Batch } from './batch.ts';
import { Model, createCustomer } from './models.ts';
import { disc, tree, type Rnd } from './props.ts';
import { ball, cone, dress, faces, hipRoof, pillar, spans, terrain, type SceneryContext, type ThemeKit } from './themes.ts';
import { shrineRoadSurface, signTexture } from './textures.ts';

const VERMILION = '#d23a1e';
const BLACK = '#17171a';
const DARK_WOOD = '#4a2c1c';
const PALE_WOOD = '#8a5d38';
const STONE = '#b9b6aa';
const WHITE = '#f1ede2';
const TILE = '#3d434c';
const GOLD = '#d9b25a';

/** 玉垣の位置(建物の手前) */
const FENCE_X = 9.15;

/** 沿道の茶屋 [左右, 中心の s] */
const CHAYA: ReadonlyArray<readonly [number, number]> = [[1, 57], [-1, 109], [1, 131], [-1, 183], [1, 224], [-1, 253]];
/**
 * 千本鳥居の位置(石段の手前と下)。仕掛けを踏むと路面から5m以上跳ねるので、
 * 一人称の視点が貫(内法6m)に当たらない、跳ねない区間にだけ立てる。電線(101, 116, 208, 248)も避ける
 */
export const TORII: ReadonlyArray<number> = [36, 40, 44, 88, 92, 188, 191, 194, 282, 286];
/** 建物が建つ区間 [左右, s0, s1] */
const BUILT: ReadonlyArray<readonly [number, number, number]> = [
  [1, 6, 27],
  [-1, 11, 19],
  [-1, -18, -5],
  ...CHAYA.map(([side, s]) => [side, s - 4.6, s + 4.6] as const),
];
const built = (side: number, s: number, margin = 0) => BUILT.some(([d, a, b]) => d === side && s > a - margin && s < b + margin);

// ---- 鳥居・灯籠・狛犬 ----

/** clear は貫の下までの高さ、half は柱の中心までの半分の幅、r は柱の太さ */
function torii(b: Batch, y: number, z: number, half: number, clear: number, r: number): void {
  const k = r / 0.3;
  const top = clear + 1.0 * k;
  for (const side of [-1, 1]) {
    b.tube([side * half, y - 0.3, z], [side * (half - 0.14 * k), y + top, z], r, VERMILION, 'paint', 14, r * 0.86);
    pillar(b, side * half, y - 0.3, z, r * 1.34, 0.85 * k, BLACK, 'paint', 14);
    pillar(b, side * half, y + 0.5 * k, z, r * 1.18, 0.07, GOLD, 'chrome', 14);
    // 貫の楔
    for (const d of [-1, 1]) b.box(0.14 * k, 0.5 * k, r * 2.4, side * (half - 0.1 * k) + d * r * 1.15, y + clear + 0.18 * k, z, BLACK);
  }
  b.box(half * 2 + 1.5 * k, 0.34 * k, 0.26 * k, 0, y + clear + 0.18 * k, z, VERMILION);
  // 島木と笠木。両端を反り上げる
  const mid = half * 1.35;
  const wing = half + 1.25 * k - mid / 2;
  const lift = 0.07;
  for (const [dy, h, d, color] of [[0, 0.3, 0.5, VERMILION], [0.31, 0.3, 0.66, BLACK]] as const) {
    b.box(mid, h * k, d * k, 0, y + top + dy * k, z, color);
    for (const side of [-1, 1]) b.box(wing, h * k, d * k, side * (mid / 2 + wing / 2 - 0.02), y + top + dy * k + (Math.sin(lift) * wing) / 2, z, color, 'paint', 0, 0, side * lift);
  }
  // 額束
  const gap = top - clear - 0.5 * k;
  b.box(0.9 * k, gap + 0.3 * k, 0.16 * k, 0, y + clear + 0.36 * k + gap / 2, z + 0.12 * k, GOLD, 'chrome');
  b.box(0.74 * k, gap + 0.14 * k, 0.1 * k, 0, y + clear + 0.36 * k + gap / 2, z + 0.18 * k, BLACK);
}

/** 石灯籠。h は全体の高さ */
function lantern(b: Batch, x: number, y: number, z: number, h: number, w: number): void {
  const fire = y + h * 0.66;
  pillar(b, x, y, z, w * 0.72, h * 0.08, '#8f8c82', 'stone', 6);
  pillar(b, x, y + h * 0.08, z, w * 0.3, h * 0.5, STONE, 'stone', 8, 0.8);
  pillar(b, x, y + h * 0.57, z, w * 0.62, h * 0.08, STONE, 'stone', 6);
  b.box(w * 0.66, h * 0.15, w * 0.66, x, fire + h * 0.07, z, '#ffd58a', 'lamp');
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) b.box(w * 0.14, h * 0.16, w * 0.14, x + dx * w * 0.33, fire + h * 0.07, z + dz * w * 0.33, STONE, 'stone');
  cone(b, x, y + h * 0.81, z, w, h * 0.14, '#6f7268', 'stone', 6);
  ball(b, x, y + h * 0.965, z, w * 0.18, h * 0.04, w * 0.18, STONE, 'stone');
}

/** 道の方を向いて座る狛犬。open は阿形(口を開けている方) */
function komainu(b: Batch, x: number, y: number, z: number, side: number, open: boolean): void {
  /** 道の側へ f だけ出た x */
  const fx = (f: number) => x - side * f;
  const c = '#c3c0b4';
  const dark = '#8f8c82';
  b.box(1.0, 0.3, 1.2, x, y + 0.15, z, dark, 'stone');
  b.box(0.8, 0.8, 1.0, x, y + 0.7, z, STONE, 'stone');
  b.box(0.96, 0.16, 1.16, x, y + 1.18, z, dark, 'stone');
  const base = y + 1.26;
  ball(b, fx(-0.16), base + 0.3, z, 0.36, 0.34, 0.38, c, 'stone');
  b.tube([fx(-0.1), base + 0.3, z], [fx(0.16), base + 0.78, z], 0.29, c, 'stone', 10, 0.24);
  for (const dz of [-0.2, 0.2]) {
    b.tube([fx(0.24), base + 0.7, z + dz], [fx(0.3), base, z + dz], 0.09, c, 'stone', 8);
    b.box(0.22, 0.1, 0.17, fx(0.36), base + 0.05, z + dz, c, 'stone');
    b.box(0.34, 0.24, 0.15, fx(-0.06), base + 0.14, z + dz * 1.9, c, 'stone');
  }
  // たてがみと頭
  for (let i = 0; i < 9; i++) {
    const a = (i / 8) * Math.PI * 1.5 - Math.PI * 0.25;
    ball(b, fx(0.12), base + 0.98 + Math.sin(a) * 0.24, z + Math.cos(a) * 0.26, 0.13, 0.13, 0.13, dark, 'stone', 0);
  }
  ball(b, fx(0.24), base + 1.02, z, 0.26, 0.24, 0.25, c, 'stone');
  b.box(0.22, 0.1, 0.3, fx(0.46), base + 1.0, z, c, 'stone');
  b.box(0.18, 0.07, 0.24, fx(0.42), base + (open ? 0.84 : 0.91), z, c, 'stone');
  if (open) b.box(0.12, 0.08, 0.2, fx(0.41), base + 0.91, z, '#7a2a22');
  for (const dz of [-0.11, 0.11]) {
    ball(b, fx(0.46), base + 1.1, z + dz, 0.035, 0.035, 0.035, BLACK, 'gloss', 0);
    cone(b, fx(0.14), base + 1.2, z + dz * 1.7, 0.08, 0.2, c, 'stone', 6);
  }
  ball(b, fx(-0.46), base + 0.55, z, 0.12, 0.34, 0.16, dark, 'stone');
}

// ---- 樹木 ----

/** 三段の円錐を重ねた杉 */
function cedar(b: Batch, x: number, y: number, z: number, h: number, rnd: Rnd): void {
  pillar(b, x, y - 0.3, z, h * 0.028, h * 0.55, '#6a3f2a', 'bark', 7, 0.7);
  const green = ['#1d4028', '#24512e', '#183822', '#2c5a30'][Math.floor(rnd() * 4)]!;
  for (let i = 0; i < 4; i++) {
    cone(b, x, y + h * (0.24 + i * 0.17), z, h * (0.2 - i * 0.034), h * (0.34 - i * 0.025), green, 'cloth', 9, rnd() * 3);
  }
}

/** 曲がった幹に平たい葉の塊を載せた松 */
function pine(b: Batch, x: number, y: number, z: number, h: number, rnd: Rnd): void {
  const lean = (rnd() - 0.5) * 1.6;
  b.tube([x, y - 0.3, z], [x + lean, y + h * 0.55, z], 0.24, '#6a3f2a', 'bark', 7, 0.18);
  b.tube([x + lean, y + h * 0.55, z], [x + lean * 0.3, y + h, z], 0.18, '#6a3f2a', 'bark', 7, 0.08);
  for (const [t, dx, dz, r] of [[1, 0, 0, 1.5], [0.82, 1.3, 0.5, 1.2], [0.7, -1.4, -0.4, 1.3], [0.56, 0.9, -1, 0.9]] as const) {
    ball(b, x + lean * 0.4 + dx, y + h * t, z + dz, r, r * 0.34, r, '#27503a', 'cloth');
  }
}

/** 葉のカードの街路樹を紅葉の色にする */
function momiji(ctx: SceneryContext, x: number, y: number, z: number): void {
  const from = ctx.leafTints.length;
  tree(ctx.batch, x, y, z, ctx.rnd, ctx.leaves, ctx.leafTints);
  // 葉の絵は緑なので、頂点色を大きくして朱に寄せる
  for (let i = from; i < ctx.leafTints.length; i++) ctx.leafTints[i]!.setRGB(4.5 + ctx.rnd() * 2.5, 0.35 + ctx.rnd() * 0.75, 0.12);
}

// ---- 建物 ----

/** 太いしめ縄と紙垂。a から b へ、中央がたるむ */
function shimenawa(b: Batch, a: readonly [number, number, number], c: readonly [number, number, number], r: number, faceX: number, faceZ: number): void {
  const at = (t: number): [number, number, number] => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t - Math.sin(t * Math.PI) * r * 2, a[2] + (c[2] - a[2]) * t];
  for (let i = 0; i < 10; i++) {
    const thick = r * (0.55 + 0.45 * Math.sin(((i + 0.5) / 10) * Math.PI));
    b.tube(at(i / 10), at((i + 1) / 10), thick, '#e8dcb0', 'fabric', 8);
  }
  // 稲妻形の紙垂
  for (const t of [0.14, 0.38, 0.62, 0.86]) {
    const p = at(t);
    for (let k = 0; k < 3; k++) {
      const off = (k % 2) * 0.14 - 0.07;
      b.box(faceX ? 0.02 : 0.18, 0.24, faceX ? 0.18 : 0.02, p[0] + faceX * 0.02 + (faceX ? 0 : off), p[1] - r - 0.1 - k * 0.22, p[2] + faceZ * 0.02 + (faceX ? off : 0), WHITE);
    }
  }
}

/** 道に面した拝殿・社殿。s0..s1 の長さで、床を石垣に載せる */
function hall(ctx: SceneryContext, side: number, s0: number, s1: number, height: number): void {
  const b = ctx.batch;
  const mid = (s0 + s1) / 2;
  const len = s1 - s0 - 1.2;
  const floor = baseHeight(ctx.stage, s0);
  const low = baseHeight(ctx.stage, s1);
  const deck = floor + 0.9;
  const out = (d: number) => side * (9.45 + d);
  b.box(6.4, deck - low + 0.5, len + 0.8, out(3.1), (deck + low - 0.5) / 2, -mid, '#96938a', 'stone');
  b.box(6.6, 0.16, len + 1, out(3.1), deck, -mid, PALE_WOOD, 'wood');
  // 本殿の壁と格子戸
  b.box(4, height, len - 1.4, out(3.8), deck + height / 2, -mid, DARK_WOOD, 'wood');
  b.box(0.1, height * 0.62, len - 2.4, out(1.76), deck + height * 0.36, -mid, WHITE, 'plaster');
  const n = Math.round((len - 2.4) / 0.42);
  for (let i = 0; i <= n; i++) b.box(0.08, height * 0.62, 0.07, out(1.68), deck + height * 0.36, -(mid - (len - 2.4) / 2 + (i * (len - 2.4)) / n), DARK_WOOD, 'wood');
  for (const h of [0.2, 0.42]) b.box(0.08, 0.07, len - 2.4, out(1.66), deck + height * h, -mid, DARK_WOOD, 'wood');
  // 向拝の朱柱と組物
  const columns = Math.max(2, Math.round(len / 3.2));
  for (let i = 0; i <= columns; i++) {
    const s = mid - len / 2 + 0.25 + (i * (len - 0.5)) / columns;
    pillar(b, out(0.35), deck, -s, 0.17, height, VERMILION, 'paint', 10);
    pillar(b, out(0.35), deck, -s, 0.24, 0.2, GOLD, 'chrome', 10);
    b.box(0.7, 0.24, 0.5, out(0.35), deck + height - 0.1, -s, DARK_WOOD, 'wood');
  }
  b.box(0.3, 0.36, len + 0.2, out(0.35), deck + height + 0.12, -mid, VERMILION);
  // 高欄と階段
  for (const h of [0.45, 0.75]) {
    for (const d of [-1, 1]) b.box(0.08, 0.08, len / 2 - 1.3, out(-0.05), deck + h, -(mid + d * (len / 4 + 0.65)), VERMILION);
  }
  for (let i = 0; i < 4; i++) b.box(0.26, 0.2, 2.6, out(-0.44 + i * 0.13), floor + 0.14 + i * 0.22, -mid, PALE_WOOD, 'wood');
  // 入母屋の屋根と、千木・鰹木
  const eave = deck + height + 0.36;
  const half = len / 2 + 0.9;
  hipRoof(b, side * 12.9, eave, -mid, half, 3.7, 3, 'z', TILE, WHITE, '#2b2f36');
  const ridge = eave + 3;
  for (const d of [-1, 1]) {
    for (const lean of [-0.6, 0.6]) b.box(0.18, 1.9, 0.14, side * 12.9 + lean * 0.34, ridge + 0.75, -(mid + d * (half - 1.9)), GOLD, 'chrome', 0, 0, -lean);
  }
  for (let i = -2; i <= 2; i++) b.tube([side * 12.3, ridge + 0.38, -(mid + i * 0.7)], [side * 13.5, ridge + 0.38, -(mid + i * 0.7)], 0.13, DARK_WOOD, 'wood', 8);
  // 正面のしめ縄・鈴緒・賽銭箱
  shimenawa(b, [out(0.1), deck + height - 0.35, -(mid - 2.2)], [out(0.1), deck + height - 0.35, -(mid + 2.2)], 0.2, -side, 0);
  ball(b, out(-0.1), deck + height - 0.7, -mid, 0.24, 0.24, 0.24, GOLD, 'chrome');
  for (let i = 0; i < 9; i++) b.tube([out(-0.1), deck + height - 0.9 - i * 0.2, -mid], [out(-0.1), deck + height - 1.1 - i * 0.2, -mid], 0.09, i % 2 ? WHITE : '#c21f26', 'fabric', 8);
  b.box(0.9, 0.62, 1.9, out(0.45), deck + 0.4, -mid, PALE_WOOD, 'wood');
  b.box(0.96, 0.08, 2, out(0.45), deck + 0.74, -mid, BLACK);
  for (let i = -3; i <= 3; i++) b.box(0.94, 0.07, 0.08, out(0.45), deck + 0.79, -(mid + i * 0.26), DARK_WOOD, 'wood');
}

/** 手水舎: 四本柱の屋根と石の水盤 */
function chozuya(ctx: SceneryContext, x: number, s: number): void {
  const b = ctx.batch;
  const y = baseHeight(ctx.stage, s);
  for (const dx of [-1.3, 1.3]) {
    for (const ds of [-1.8, 1.8]) {
      b.box(0.3, 0.3, 0.3, x + dx, y + 0.15, -(s + ds), STONE, 'stone');
      pillar(b, x + dx, y + 0.2, -(s + ds), 0.13, 2.8, VERMILION, 'paint', 8);
    }
  }
  for (const dx of [-1.3, 1.3]) b.box(0.16, 0.22, 3.9, x + dx, y + 3.0, -s, DARK_WOOD, 'wood');
  hipRoof(b, x, y + 3.15, -s, 2.5, 2, 1.4, 'z', TILE, WHITE, '#2b2f36');
  b.box(1.3, 0.8, 2.4, x, y + 0.4, -s, '#a7a498', 'stone');
  b.box(1.1, 0.06, 2.2, x, y + 0.79, -s, '#3d8ea8', 'glass');
  for (let i = -2; i <= 2; i++) {
    b.tube([x - 0.7, y + 0.86, -(s + i * 0.4)], [x + 0.7, y + 0.86, -(s + i * 0.4)], 0.018, '#c9a35a', 'wood', 6);
    disc(b, x + 0.72, y + 0.88, -(s + i * 0.4), 0.09, 0.12, '#c9a35a', 'wood');
  }
}

/** 参道を見下ろす奥の本殿(スタートの後ろ) */
function backHall(ctx: SceneryContext): void {
  const b = ctx.batch;
  const s = -24;
  const y = baseHeight(ctx.stage, s);
  b.box(15, 1.2, 7, 0, y + 0.1, -(s - 3), '#96938a', 'stone');
  b.box(11, 4, 4, 0, y + 2.7, -(s - 3.6), DARK_WOOD, 'wood');
  b.box(8, 2.8, 0.1, 0, y + 2.2, -(s - 1.55), WHITE, 'plaster');
  for (let i = -9; i <= 9; i++) b.box(0.08, 2.8, 0.08, i * 0.42, y + 2.2, -(s - 1.45), DARK_WOOD, 'wood');
  for (const x of [-5.6, -2.8, 2.8, 5.6]) pillar(b, x, y + 0.7, -(s - 0.3), 0.22, 4, VERMILION, 'paint', 10);
  hipRoof(b, 0, y + 5, -(s - 2.6), 7.6, 4.2, 3.6, 'x', TILE, WHITE, '#2b2f36');
  for (const x of [-4, 4]) for (const lean of [-0.6, 0.6]) b.box(0.14, 2.1, 0.18, x, y + 9.4, -(s - 2.6) + lean * 0.38, GOLD, 'chrome', lean, 0, 0);
  shimenawa(b, [-4.2, y + 4.4, -(s - 0.2)], [4.2, y + 4.4, -(s - 0.2)], 0.3, 0, -1);
  b.box(2.4, 0.8, 1, 0, y + 1.1, -(s - 0.3), PALE_WOOD, 'wood');
}

// ---- 茶屋と提灯 ----

/** 提灯1個(原点は吊り下げ点)。赤と白の縞を頂点色で持つ */
function chochinGeometry(white: boolean): THREE.BufferGeometry {
  const paint = (g: THREE.BufferGeometry, color: string, y: number) => {
    const out = g.index ? g.toNonIndexed() : g;
    if (out !== g) g.dispose();
    out.translate(0, y, 0);
    const c = new THREE.Color(color);
    const colors = new Float32Array(out.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
    out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return out;
  };
  const parts = [
    paint(new THREE.SphereGeometry(0.2, 12, 8).scale(1, 1.3, 1), white ? '#fff1d2' : '#e8321c', -0.42),
    paint(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 10), BLACK, -0.17),
    paint(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 10), BLACK, -0.68),
    paint(new THREE.CylinderGeometry(0.203, 0.203, 0.07, 12, 1, true), white ? '#d62a1c' : '#fff1d2', -0.42),
    paint(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 4), BLACK, -0.08),
  ];
  const merged = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return merged;
}

/** 揺れる提灯をまとめて描く */
function chochin(ctx: SceneryContext, spots: Array<[number, number, number]>): void {
  const material = ctx.own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: 0x4a1c08 }));
  const meshes = [false, true].map((white) => {
    const list = spots.filter((_, i) => (i % 2 === 1) === white);
    const mesh = ctx.own(new THREE.InstancedMesh(ctx.own(chochinGeometry(white)), material, list.length));
    mesh.frustumCulled = false;
    ctx.group.add(mesh);
    return { mesh, list };
  });
  const dummy = new THREE.Object3D();
  const swing = (time: number) => {
    for (const { mesh, list } of meshes) {
      list.forEach(([x, y, z], i) => {
        dummy.position.set(x, y, z);
        dummy.rotation.set(Math.sin(time * 1.9 + z + i) * 0.09, 0, Math.sin(time * 2.4 + z * 0.7) * 0.13);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  swing(0);
  ctx.animate((_sim, time) => swing(time));
}

/** 瓦屋根・白漆喰と格子・暖簾の和風茶屋 */
function chaya(ctx: SceneryContext, side: number, mid: number, index: number, lanterns: Array<[number, number, number]>): void {
  const b = ctx.batch;
  const len = 7.6;
  const floor = baseHeight(ctx.stage, mid);
  const low = baseHeight(ctx.stage, mid + len / 2) - 0.3;
  const out = (d: number) => side * (9.45 + d);
  b.box(4.6, floor - low + 0.35, len + 0.3, out(2.3), (floor + 0.35 + low) / 2, -mid, '#8d897e', 'stone');
  b.box(3.6, 4.6, len, out(2.7), floor + 2.6, -mid, WHITE, 'plaster');
  for (const t of [-0.5, -0.17, 0.17, 0.5]) b.box(0.24, 4.6, 0.2, out(0.86), floor + 2.6, -(mid + t * (len - 0.2)), DARK_WOOD, 'wood');
  for (const h of [0.4, 2.75, 4.85]) b.box(0.22, 0.18, len, out(0.86), floor + h, -mid, DARK_WOOD, 'wood');
  // 2階の格子窓
  for (const t of [-0.33, 0, 0.33]) {
    const s = mid + t * (len - 0.2);
    b.box(0.08, 1.3, 1.7, out(0.88), floor + 3.8, -s, '#20140d', 'paint');
    for (let i = -4; i <= 4; i++) b.box(0.08, 1.3, 0.06, out(0.8), floor + 3.8, -(s + i * 0.2), PALE_WOOD, 'wood');
  }
  // 1階の店先: 品物の棚と暖簾
  b.box(0.08, 2.2, len - 0.5, out(0.89), floor + 1.55, -mid, '#2a1a10', 'paint');
  b.box(0.7, 0.8, len * 0.62, out(0.55), floor + 0.75, -(mid - 0.6), PALE_WOOD, 'wood');
  for (let i = 0; i < 9; i++) {
    b.box(0.45, 0.16, 0.34, out(0.55), floor + 1.23, -(mid - 2.7 + i * 0.52), ['#d88aa0', '#8ab060', '#e8dcc0', '#c07a40'][i % 4]!, 'cloth');
  }
  const noren = index % 2 ? '#24386e' : '#b32620';
  for (let i = 0; i < 8; i++) {
    const s = mid - 2.9 + i * 0.83;
    b.box(0.04, 0.86, 0.76, out(0.36), floor + 2.18, -s, noren, 'fabric');
    if (i % 2) disc(b, out(0.33), floor + 2.18, -s, 0.19, 0.02, WHITE, 'paint', 0, Math.PI / 2);
  }
  b.tube([out(0.36), floor + 2.64, -(mid - 3.4)], [out(0.36), floor + 2.64, -(mid + 3.4)], 0.04, BLACK, 'wood', 6);
  // 庇と屋根
  b.box(1.3, 0.14, len + 0.6, out(0.35), floor + 2.92, -mid, TILE, 'roof', 0, 0, side * 0.3);
  hipRoof(b, side * 11.7, floor + 5, -mid, len / 2 + 0.6, 2.9, 2.1, 'z', TILE, WHITE, '#2b2f36');
  for (let i = 0; i < 4; i++) lanterns.push([out(-0.18), floor + 2.78, -(mid - 2.9 + i * 1.93)]);
  // 赤い毛氈の縁台
  b.box(0.7, 0.1, 2.4, out(-0.05), floor + 0.55, -(mid + 1.7), '#c1272d', 'fabric');
  for (const d of [-1, 1]) b.box(0.6, 0.5, 0.1, out(-0.05), floor + 0.27, -(mid + 1.7 + d * 1), DARK_WOOD, 'wood');
}

// ---- 景色 ----

function scenery(ctx: SceneryContext): void {
  const { stage, batch: b, rnd, endS, endY } = ctx;
  terrain(ctx, -30, endS + 2, 9.4, '#4c6a38', 'cloth');

  // 朱色の玉垣。建物の前は空ける
  for (const [s0, y0, s1, y1] of spans(stage, -28, endS - 2, 5)) {
    const tilt = Math.atan2(y1 - y0, s1 - s0);
    const len = Math.hypot(s1 - s0, y1 - y0);
    for (const side of [-1, 1]) {
      const x = side * FENCE_X;
      const n = Math.max(1, Math.round((s1 - s0) / 0.62));
      for (let i = 0; i < n; i++) {
        const s = s0 + ((i + 0.5) * (s1 - s0)) / n;
        if (built(side, s)) continue;
        const y = baseHeight(stage, s);
        b.box(0.17, 1.2, 0.17, x, y + 0.62, -s, VERMILION);
        b.box(0.23, 0.09, 0.23, x, y + 1.26, -s, BLACK);
      }
      if (built(side, (s0 + s1) / 2, -0.5)) continue;
      for (const h of [0.45, 0.95]) b.box(0.08, 0.11, len, x, (y0 + y1) / 2 + h, -(s0 + s1) / 2, VERMILION, 'paint', tilt);
      b.box(0.34, 0.24, len, x, (y0 + y1) / 2 + 0.1, -(s0 + s1) / 2, '#a5a296', 'stone', tilt);
    }
  }

  // 杉と松の並木。手前と奥の二列
  for (const side of [-1, 1]) {
    for (let s = -28; s < endS; s += 3.6 + rnd() * 1.8) {
      const y = baseHeight(stage, s);
      const x = side * (11 + rnd() * 2.2);
      if (!built(side, s, 1.2)) {
        if (rnd() < 0.2) pine(b, x, y, -s, 5.5 + rnd() * 2.5, rnd);
        else cedar(b, x, y, -s, 9 + rnd() * 5, rnd);
      }
      cedar(b, side * (17 + rnd() * 7), y, -(s + 2), 11 + rnd() * 7, rnd);
      if (rnd() < 0.5) cedar(b, side * (27 + rnd() * 14), y, -(s + rnd() * 3), 10 + rnd() * 8, rnd);
    }
  }

  // ---- 境内 ----
  backHall(ctx);
  hall(ctx, 1, 6, 27, 3.6);
  chozuya(ctx, -11, 15);
  hall(ctx, -1, -18, -5, 2.8);
  // 大鳥居をくぐって参道へ
  torii(b, baseHeight(stage, 22), -22, 8.75, 7.4, 0.52);
  for (const side of [-1, 1]) {
    komainu(b, side * 8.85, baseHeight(stage, 26), -26, side, side > 0);
    lantern(b, side * 8.95, baseHeight(stage, 30), -30, 3.4, 0.7);
    for (const s of [-10, -2, 13, 19]) lantern(b, side * 8.7, baseHeight(stage, s), -s, 2.2, 0.45);
  }

  // ---- 参道 ----
  for (const s of TORII) torii(b, baseHeight(stage, s), -s, 8.45, 6, 0.3);
  const lanterns: Array<[number, number, number]> = [];
  CHAYA.forEach(([side, s], i) => chaya(ctx, side, s, i, lanterns));
  // 大鳥居の間の道しるべにも提灯を下げる
  for (const side of [-1, 1]) for (let s = 4; s <= 18; s += 2.4) lanterns.push([side * (side > 0 ? 9.2 : 9.35), baseHeight(stage, s) + 3.2, -s]);
  chochin(ctx, lanterns);
  for (const side of [-1, 1]) b.tube([side * 9.3, baseHeight(stage, 3) + 3.2, -3], [side * 9.3, baseHeight(stage, 19) + 3.2, -19], 0.03, BLACK, 'wood', 5);

  // 通行人が渡る所は飛び石
  for (const p of stage.pedestrians) {
    if (p.kind !== 'cross') continue;
    for (let i = -5; i <= 5; i++) {
      for (const d of [-0.55, 0.55]) {
        const s = p.s + d + (i % 2) * 0.2;
        disc(b, i * 1.08, baseHeight(stage, s) + 0.012, -s, 0.46, 0.02, '#c6c3b6', 'stone', Math.atan2(baseHeight(stage, s + 0.5) - baseHeight(stage, s - 0.5), 1));
      }
    }
  }

  // ---- ゴールの周りと遠くの山 ----
  for (let i = 0; i < 90; i++) {
    const x = (rnd() - 0.5) * 90;
    const s = stage.matS + 18 + rnd() * 70;
    if (Math.abs(x) < 9 && s < stage.matS + 26) continue;
    cedar(b, x, endY, -s, 9 + rnd() * 9, rnd);
  }
  for (let i = 0; i < 22; i++) {
    const side = i % 2 ? 1 : -1;
    const far = i < 6;
    const x = far ? (i - 2.5) * 62 : side * (78 + rnd() * 60);
    const s = far ? stage.matS + 190 + rnd() * 60 : (i / 22) * (stage.matS + 150) + 10;
    const r = (far ? 62 : 36) + rnd() * 24;
    cone(b, x, endY - 10, -s, r, r * (0.55 + rnd() * 0.3), ['#35573c', '#2c4a36', '#43674a', '#4d7058'][Math.floor(rnd() * 4)]!, 'cloth', 9, rnd() * 3);
  }
}

// ---- 歩道の小物(当たり判定は stages.ts のまま) ----

function obstacle(ctx: SceneryContext, o: Obstacle, y: number): void {
  const b = ctx.batch;
  const side = Math.sign(o.x);
  const z = -o.s;
  if (o.kind === 'lamp') lantern(b, o.x, y, z, 4, 0.42);
  else if (o.kind === 'pole') {
    // 紅白の幟
    pillar(b, o.x, y - 0.2, z, 0.09, 8.8, '#b99a5c', 'wood', 8);
    ball(b, o.x, y + 8.66, z, 0.13, 0.13, 0.13, GOLD, 'chrome');
    b.box(1.1, 0.08, 0.08, o.x + side * 0.55, y + 8.2, z, DARK_WOOD, 'wood');
    for (let i = 0; i < 8; i++) b.box(0.9, 0.7, 0.04, o.x + side * 0.58, y + 7.8 - i * 0.7, z, i % 2 ? WHITE : '#c8241e', 'fabric');
    for (const h of [6.4, 4.3]) disc(b, o.x + side * 0.58, y + h, z + 0.03, 0.26, 0.02, h > 5 ? '#c8241e' : WHITE, 'paint', Math.PI / 2);
  } else if (o.kind === 'bollard') {
    b.box(0.2, 0.82, 0.2, o.x, y + 0.41, z, VERMILION);
    cone(b, o.x, y + 0.82, z, 0.17, 0.12, BLACK, 'paint', 4, Math.PI / 4);
  } else if (o.kind === 'dumpster') {
    // 奉納箱
    b.box(0.96, 1.1, 1.9, o.x, y + 0.67, z, PALE_WOOD, 'wood');
    for (const dz of [-0.9, 0, 0.9]) b.box(1.02, 1.14, 0.1, o.x, y + 0.68, z + dz, DARK_WOOD, 'wood');
    b.box(1.08, 0.1, 2.02, o.x, y + 1.29, z, BLACK);
    for (let i = -3; i <= 3; i++) b.box(0.98, 0.08, 0.09, o.x, y + 1.36, z + i * 0.24, DARK_WOOD, 'wood');
    for (const dz of [-0.45, 0.45]) disc(b, o.x - side * 0.5, y + 0.72, z + dz, 0.22, 0.03, GOLD, 'chrome', 0, Math.PI / 2);
  } else if (o.kind === 'newsbox') {
    // おみくじ箱
    for (const dz of [-0.18, 0.18]) b.box(0.08, 0.45, 0.08, o.x, y + 0.22, z + dz, DARK_WOOD, 'wood');
    b.box(0.44, 0.34, 0.5, o.x, y + 0.6, z, VERMILION);
    pillar(b, o.x, y + 0.77, z, 0.15, 0.34, '#c9a35a', 'wood', 6);
    disc(b, o.x, y + 1.12, z, 0.05, 0.03, BLACK, 'paint');
  } else if (o.kind === 'hydrant') {
    // 石の水鉢
    pillar(b, o.x, y, z, 0.12, 0.45, STONE, 'stone', 8);
    pillar(b, o.x, y + 0.45, z, 0.19, 0.4, STONE, 'stone', 10, 1.25);
    disc(b, o.x, y + 0.855, z, 0.19, 0.02, '#3d8ea8', 'glass');
  } else if (o.kind === 'tree') {
    if (ctx.rnd() < 0.4) momiji(ctx, o.x, y, z);
    else {
      disc(b, o.x, y + 0.04, z, 0.55, 0.08, '#8f8c82', 'stone');
      cedar(b, o.x, y + 0.3, z, 5.6 + ctx.rnd() * 1.2, ctx.rnd);
    }
  }
}

// ---- 仕掛けの見た目 ----

/** 米俵と酒樽を積んだ大八車 */
function cart(b: Batch, x: number, y: number, z: number): void {
  b.box(1.7, 0.14, 3.2, x, y + 0.62, z, PALE_WOOD, 'wood');
  for (const dx of [-0.92, 0.92]) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const n = ((i + 1) / 16) * Math.PI * 2;
      b.tube([x + dx, y + 0.62 + Math.sin(a) * 0.56, z + Math.cos(a) * 0.56], [x + dx, y + 0.62 + Math.sin(n) * 0.56, z + Math.cos(n) * 0.56], 0.06, BLACK, 'wood', 5);
      if (i % 2 === 0) b.tube([x + dx, y + 0.62, z], [x + dx, y + 0.62 + Math.sin(a) * 0.56, z + Math.cos(a) * 0.56], 0.028, DARK_WOOD, 'wood', 4);
    }
    disc(b, x + dx, y + 0.62, z, 0.12, 0.16, DARK_WOOD, 'wood', 0, Math.PI / 2);
  }
  for (const dx of [-0.7, 0.7]) b.tube([x + dx, y + 0.62, z + 1.5], [x + dx, y + 0.28, z + 2.1], 0.055, DARK_WOOD, 'wood', 6);
  // 米俵
  for (const [dx, dy, dz] of [[-0.42, 0.95, -1], [0.42, 0.95, -1], [0, 1.32, -1], [-0.42, 0.95, -0.2], [0.42, 0.95, -0.2], [0, 1.32, -0.2]] as const) {
    b.tube([x + dx, y + dy, z + dz - 0.36], [x + dx, y + dy, z + dz + 0.36], 0.27, '#d8b566', 'fabric', 10);
    for (const t of [-0.22, 0.22]) disc(b, x + dx, y + dy, z + dz + t, 0.285, 0.05, '#8a6a30', 'fabric', Math.PI / 2);
  }
  // 酒樽
  for (const dx of [-0.42, 0.42]) {
    pillar(b, x + dx, y + 0.69, z + 0.85, 0.36, 0.7, '#e8e0c8', 'fabric', 12);
    for (const h of [0.8, 1.26]) pillar(b, x + dx, y + h, z + 0.85, 0.375, 0.07, '#9a7a40', 'wood', 12);
    disc(b, x + dx, y + 1.06, z + 1.23, 0.18, 0.02, '#c8241e', 'paint', Math.PI / 2);
  }
}

/** 朱と白の蛇の目の野点傘(原点は傘の布の高さ) */
function parasol(canopy: Batch, index: number): void {
  const color = index % 3 === 1 ? '#c81e3a' : VERMILION;
  const bands: Array<[number, number, number, number, string]> = [
    [0.01, 0.42, 0.85, 0.08, color],
    [0.85, 0.08, 1.2, -0.08, WHITE],
    [1.2, -0.08, 1.9, -0.34, color],
  ];
  for (const [r0, y0, r1, y1, tint] of bands) {
    const g = new THREE.LatheGeometry([new THREE.Vector2(r1, y1), new THREE.Vector2(r0, y0)], 32);
    canopy.put(g, tint, 'fabric');
    g.dispose();
  }
  for (let k = 0; k < 32; k += 2) {
    const a = (k / 32) * Math.PI * 2;
    canopy.tube([0, 0.44, 0], [Math.sin(a) * 1.9, -0.33, Math.cos(a) * 1.9], 0.014, '#3a2114', 'wood', 4);
    if (k % 4 === 0) canopy.tube([0, -0.36, 0], [Math.sin(a) * 1.0, -0.03, Math.cos(a) * 1.0], 0.012, '#c9a35a', 'wood', 4);
  }
  disc(canopy, 0, 0.5, 0, 0.09, 0.16, BLACK, 'gloss');
}

/** 岩を積んだ手水の水盤(外側の縁は level が作る) */
function fountain(b: Batch, x: number, y: number, z: number): void {
  for (const [dx, h, dz, r] of [[0, 0.35, 0, 0.75], [0.45, 0.3, 0.3, 0.45], [-0.4, 0.3, -0.35, 0.5], [0.05, 0.9, -0.05, 0.5], [0, 1.34, 0, 0.34]] as const) {
    ball(b, x + dx, y + h, z + dz, r, r * 0.75, r, '#77766a', 'stone');
  }
  ball(b, x - 0.2, y + 1.1, z + 0.3, 0.3, 0.14, 0.3, '#4c7034', 'cloth');
  b.tube([x, y + 0.5, z], [x, y + 1.95, z], 0.09, '#7a9a40', 'gloss', 8);
  b.tube([x, y + 1.9, z], [x + 0.55, y + 1.75, z], 0.07, '#7a9a40', 'gloss', 8);
}

/** 石段: 前縁の長い石と、蹴上げの石積み */
function step(b: Batch, s0: number, y0: number, y1: number, rnd: Rnd): void {
  const width = ROAD_HALF * 2 + 4.4;
  for (let x = -width / 2; x < width / 2 - 0.01; ) {
    const w = Math.min(width / 2 - x, 1.5 + rnd() * 1.3);
    const curb = Math.abs(x + w / 2) > ROAD_HALF ? 0.14 : 0;
    const tint = ['#d8d5c8', '#cbc8bb', '#c0bdb0'][Math.floor(rnd() * 3)]!;
    b.box(w - 0.06, 0.16, 0.5, x + w / 2, y0 + curb - 0.02, -s0 + 0.14, tint, 'stone');
    b.box(w - 0.09, y0 - y1, 0.14, x + w / 2, (y0 + y1) / 2 + curb - 0.08, -s0 - 0.28, rnd() < 0.5 ? '#77756a' : '#86847a', 'stone');
    x += w;
  }
  // 下の段に落ちる影と苔
  b.box(ROAD_HALF * 2 - 0.1, 0.02, 0.5, 0, y1 + 0.012, -s0 - 0.62, '#35402c', 'stone');
  // 両脇の耳石。一段ごとに高さが変わって、石段の形がはっきり見える
  for (const side of [-1, 1]) {
    b.box(0.34, y0 - y1 + 0.75, 2.4, side * 8.86, y0 - (y0 - y1) / 2 + 0.2, -s0 + 0.95, '#a9a699', 'stone');
    b.box(0.46, 0.14, 2.5, side * 8.86, y0 + 0.62, -s0 + 0.95, '#dcd9cc', 'stone');
  }
}

// ---- ゴールと注文客 ----

/** 社務所。壁と屋根は物理の家に合わせる */
function goal(ctx: SceneryContext): void {
  const { stage, batch: b, endY } = ctx;
  const hx = stage.matX;
  const front = stage.matS + HOUSE_FRONT;
  b.box(10, 3.6, 6, hx, endY + 1.8, -(front + 3), WHITE, 'plaster');
  b.box(10.14, 0.7, 6.14, hx, endY + 0.35, -(front + 3), '#8d897e', 'stone');
  for (const x of [-4.95, -3.1, -1.15, 1.15, 3.1, 4.95]) b.box(0.2, 3.6, 0.14, hx + x, endY + 1.8, -front, DARK_WOOD, 'wood');
  for (const h of [0.72, 2.62, 3.5]) b.box(10.1, 0.18, 0.14, hx, endY + h, -front + 0.01, DARK_WOOD, 'wood');
  // 木の引き戸
  b.box(2.2, 2.5, 0.08, hx, endY + 1.25, -front + 0.02, '#f4ecd4', 'paint');
  for (const x of [-1.1, 0, 1.1]) b.box(0.1, 2.5, 0.06, hx + x, endY + 1.25, -front + 0.09, PALE_WOOD, 'wood');
  for (const x of [-0.82, -0.55, -0.28, 0.28, 0.55, 0.82]) b.box(0.035, 2.5, 0.04, hx + x, endY + 1.25, -front + 0.09, PALE_WOOD, 'wood');
  for (const h of [0.1, 0.9, 1.7, 2.45]) b.box(2.2, 0.07, 0.04, hx, endY + h, -front + 0.1, PALE_WOOD, 'wood');
  b.box(3, 0.14, 0.9, hx, endY + 0.08, -front + 0.45, PALE_WOOD, 'wood');
  // 格子窓
  for (const x of [-3.1 - 0.95 + 0.05, 3.1 + 0.9]) {
    b.box(1.6, 1.3, 0.08, hx + x, endY + 1.65, -front + 0.03, '#f4ecd4', 'paint');
    for (let i = -4; i <= 4; i++) b.box(0.05, 1.3, 0.05, hx + x + i * 0.18, endY + 1.65, -front + 0.1, DARK_WOOD, 'wood');
    for (const h of [1.05, 1.65, 2.25]) b.box(1.66, 0.07, 0.06, hx + x, endY + h, -front + 0.11, DARK_WOOD, 'wood');
  }
  for (const x of [-2.1, 2.1]) {
    disc(b, hx + x, endY + 2.02, -front + 0.3, 0.24, 0.5, '#e8321c', 'lamp');
    for (const h of [1.74, 2.3]) disc(b, hx + x, endY + h, -front + 0.3, 0.15, 0.08, BLACK, 'paint');
  }
  // 切妻の瓦屋根(当たり判定と同じ勾配)
  const pitch = 0.38;
  const slope = 3.4 / Math.cos(pitch);
  for (const dir of [1, -1]) {
    b.box(11, 0.3, slope, hx, endY + 3.6 + Math.tan(pitch) * 1.7, -(front + 3 - dir * 1.7), TILE, 'roof', dir * pitch);
    b.box(11.2, 0.2, 0.7, hx, endY + 3.74, -(front + 3 - dir * 3.5), '#2b2f36', 'roof', dir * 0.08);
    // 軒先の丸瓦と、反り上がる隅
    for (let i = -10; i <= 10; i++) disc(b, hx + i * 0.53, endY + 3.73, -(front + 3 - dir * 3.83), 0.1, 0.08, '#545b66', 'gloss', Math.PI / 2);
    for (const x of [-5.6, 5.6]) b.box(0.6, 0.16, 0.9, hx + x, endY + 3.92, -(front + 3 - dir * 3.4), '#2b2f36', 'roof', dir * 0.2, 0, Math.sign(x) * 0.3);
  }
  const ridge = endY + 3.75 + Math.tan(pitch) * 3.4;
  b.box(11.2, 0.36, 0.5, hx, ridge, -(front + 3), '#2b2f36', 'roof');
  for (const x of [-5.6, 5.6]) {
    b.box(0.2, 0.62, 0.62, hx + x, ridge + 0.14, -(front + 3), '#545b66', 'gloss');
    disc(b, hx + x, ridge + 0.14, -(front + 3), 0.16, 0.26, GOLD, 'chrome', 0, Math.PI / 2);
  }
  const gableH = Math.tan(pitch) * 3;
  for (const x of [hx - 4.98, hx + 4.98]) {
    faces(b, [[x, endY + 3.6, -front], [x, endY + 3.6, -(front + 6)], [x, endY + 3.6 + gableH, -(front + 3)], [x, endY + 3.6 + gableH, -(front + 3)]], WHITE, 'plaster');
  }
  // 木の看板
  const sign = ctx.own(signTexture('PIZZA HERE!', '#5a3620', '#fff3d6'));
  const board = new THREE.Mesh(
    ctx.own(new THREE.PlaneGeometry(4.2, 1.05)),
    ctx.own(new THREE.MeshStandardMaterial({ map: sign, roughness: 0.5, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.25 })),
  );
  board.position.set(hx, endY + 3.12, -front + 0.16);
  ctx.group.add(board);
  shimenawa(b, [hx - 1.5, endY + 2.62, -front + 0.24], [hx + 1.5, endY + 2.62, -front + 0.24], 0.09, 0, 1);
  for (const x of [-5.7, 5.7]) lantern(b, hx + x, endY, -(front - 0.4), 2.4, 0.5);
}

/** 白衣に浅葱の袴、黒い烏帽子の神主さん */
function customer() {
  const c = createCustomer({ shirt: '#f4f2ea', pants: '#1f9aa0', hair: '#1c130c', skin: '#d99c75', shoes: '#141416', cut: 'short', extra: 'none', accent: '#1f9aa0' });
  const m = new Model();
  const skirt = new THREE.LatheGeometry([[0.29, 0.07], [0.22, 0.55], [0.155, 1.02], [0.15, 1.08]].map(([r, y]) => new THREE.Vector2(r, y)), 18);
  m.add(skirt, '#22a6aa', 'cloth', 0, 0, 0, 0, 0, 0, 1, 1, 0.74);
  for (const x of [-0.12, -0.04, 0.04, 0.12]) m.add(new THREE.BoxGeometry(0.008, 0.8, 0.008), '#14767c', 'cloth', x, 0.52, -0.178, 0.09);
  m.add(new THREE.BoxGeometry(0.31, 0.07, 0.235), '#eef2f0', 'cloth', 0, 1.07, 0);
  for (const side of [-1, 1]) m.add(new THREE.BoxGeometry(0.035, 0.26, 0.02), '#ffffff', 'cloth', side * 0.05, 1.36, -0.14, -0.1, 0, side * 0.42);
  // 烏帽子
  m.add(new THREE.CylinderGeometry(0.075, 0.12, 0.25, 14), '#121215', 'leather', 0, 1.86, 0.015, -0.12, 0, 0, 1, 1, 0.8);
  m.add(new THREE.SphereGeometry(0.076, 12, 8), '#121215', 'leather', 0, 1.98, 0.0, 0, 0, 0, 1, 1.1, 0.8);
  return dress(c, 1.18, m.build(), () => {
    const sleeve = new Model();
    sleeve.add(new THREE.BoxGeometry(0.15, 0.4, 0.2), '#f4f2ea', 'cloth', 0, -0.27, 0.035);
    return sleeve.build();
  });
}

export const shrine: ThemeKit = {
  road: shrineRoadSurface,
  paving: { kind: 'stone', walk: '#aaa89c', curb: ['#d3d0c3', '#bebbae', '#c9c6b9'], post: ['#a8764a', 'wood'] },
  step,
  scenery,
  obstacle,
  cart,
  parasol,
  fountain,
  goal,
  customer,
  cheer: 0.5,
};
