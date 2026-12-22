/** Stage 3「王都城下町メガジャンプ」: 木骨造りの城下町・城門とお堀・中庭・王宮・王様 */
import * as THREE from 'three';
import { CASTLE_GATE, HOUSE_FRONT, ROAD_HALF, baseHeight, type Obstacle } from '../core/stages.ts';
import type { Batch } from './batch.ts';
import type { KindName } from './materials.ts';
import { Model, createCustomer } from './models.ts';
import { disc, tree, type Rnd } from './props.ts';
import { ball, cone, dress, faces, pillar, spans, terrain, type SceneryContext, type ThemeKit } from './themes.ts';
import { castleRoadSurface, signTexture } from './textures.ts';

const BEAM = '#3d2314';
const PLASTERS = ['#f1e6cc', '#f6f1e4', '#e6cf94', '#c98a68', '#e9dcc0', '#d8b98a'];
const ROOFS = ['#a4432e', '#8c3626', '#b85a38', '#4d5d73', '#5a6880'];
const WALL = '#c2b6a0';
const WALL_DARK = '#968b78';
const IRON = '#26282d';
const GOLD = '#e0b64c';
const RED = '#a5141f';
const BLUE = '#24478c';
const WINDOW = '#2b3f55';

/** 城下町の終わり。ここから城門まではお堀 */
const TOWN_END = 285;
/** 中央の通りを照らすかがり火の間隔(m) */
const TORCH_GAP = 9;

// ---- 城下町 ----

/** 通りへ向いた建物。side 側の s0..s1 に建つ */
function house(ctx: SceneryContext, side: number, s0: number, s1: number): void {
  const { stage, batch: b, rnd } = ctx;
  const mid = (s0 + s1) / 2;
  const w = s1 - s0 - 0.06;
  const y0 = baseHeight(stage, s0);
  const y1 = baseHeight(stage, s1);
  const low = Math.min(y0, y1);
  const high = Math.max(y0, y1);
  const floor = baseHeight(stage, mid);
  const face = side * 8.95;
  /** 壁面から通り側へ d だけ出た x */
  const out = (d: number) => face - side * d;
  const plaster = PLASTERS[Math.floor(rnd() * PLASTERS.length)]!;
  const roof = ROOFS[Math.floor(rnd() * ROOFS.length)]!;
  const stories = rnd() < 0.45 ? 2 : 1;
  const base = high + 3.2;
  const top = base + stories * 2.35 + rnd() * 0.5;

  // 石造りの1階とアーチ
  b.box(4, base - low + 1, w, side * 10.95, (base + low - 1) / 2, -mid, rnd() < 0.5 ? '#b9ad97' : '#a89a86', 'stone');
  const arch = (s: number, width: number, height: number, inner: string, kind: KindName) => {
    b.box(0.06, height, width, out(0.03), floor + height / 2, -s, inner, kind);
    disc(b, out(0.03), floor + height, -s, width / 2, 0.055, inner, kind, 0, Math.PI / 2);
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI;
      b.box(0.2, 0.24, (width / 2) * 0.46, out(0.08), floor + height + Math.sin(a) * (width / 2 + 0.1), -s + Math.cos(a) * (width / 2 + 0.1), '#ded3bc', 'stone', a - Math.PI / 2);
    }
    for (const d of [-1, 1]) b.box(0.2, height, 0.2, out(0.08), floor + height / 2, -s + d * (width / 2 + 0.1), '#ded3bc', 'stone');
  };
  const doorS = mid + (rnd() < 0.5 ? -1 : 1) * w * 0.3;
  arch(doorS, 1.15, 1.85, '#5c3a22', 'wood');
  b.box(0.1, 0.06, 0.95, out(0.06), floor + 1.0, -doorS, IRON, 'metal');
  const winS = mid - (doorS - mid) * 0.65;
  arch(winS, Math.min(2.2, w * 0.36), 1.35, '#ffffff', 'shop');
  b.box(0.4, 0.14, Math.min(2.4, w * 0.4), out(0.2), floor + 0.62, -winS, '#7a4a2a', 'wood');

  // 突き出した木骨の上階
  b.box(4.25, top - base, w, side * 10.85, (top + base) / 2, -mid, plaster, 'plaster');
  const bays = Math.max(2, Math.round(w / 2.1));
  const bay = w / bays;
  const front = out(0.24);
  for (let k = 0; k <= stories; k++) b.box(0.14, 0.2, w, front, base + (k * (top - base)) / stories, -mid, BEAM, 'wood');
  const storey = (top - base) / stories;
  for (let k = 0; k < stories; k++) {
    const y = base + k * storey;
    for (let i = 0; i <= bays; i++) b.box(0.13, storey, 0.16, front, y + storey / 2, -(s0 + 0.08 + (i * (w - 0.16)) / bays), BEAM, 'wood');
    for (let i = 0; i < bays; i++) {
      const s = s0 + (i + 0.5) * bay;
      if ((i + k) % 2 === 0 || bays === 2) {
        // 窓と花鉢
        b.box(0.06, 1.2, 1.0, out(0.2), y + 1.3, -s, '#e8dfc8', 'paint');
        b.box(0.08, 1.04, 0.84, out(0.22), y + 1.3, -s, WINDOW, 'glass');
        b.box(0.1, 1.04, 0.05, out(0.24), y + 1.3, -s, BEAM, 'wood');
        b.box(0.1, 0.05, 0.84, out(0.24), y + 1.4, -s, BEAM, 'wood');
        b.box(0.3, 0.2, 1.06, out(0.36), y + 0.6, -s, '#6b3f24', 'wood');
        for (let f = -2; f <= 2; f++) {
          ball(b, out(0.4), y + 0.77, -(s + f * 0.21), 0.14, 0.13, 0.14, '#3c6b30', 'cloth', 0);
          ball(b, out(0.48), y + 0.82 + (f & 1) * 0.06, -(s + f * 0.2), 0.07, 0.07, 0.07, ['#d8323c', '#f0c23a', '#e86ab0'][(i + k + 3) % 3]!, 'cloth', 0);
        }
      } else {
        // 斜めの筋交い
        const span = bay - 0.16;
        const len = Math.hypot(span, storey - 0.2);
        const tilt = Math.atan2(storey - 0.2, span);
        for (const d of rnd() < 0.5 ? [-1, 1] : [1]) b.box(0.1, 0.13, len, front, y + storey / 2, -s, BEAM, 'wood', d * tilt);
      }
    }
  }
  for (let i = 0; i <= bays * 2; i++) b.box(0.3, 0.16, 0.14, out(0.14), base - 0.16, -(s0 + 0.1 + (i * (w - 0.2)) / (bays * 2)), BEAM, 'wood');

  // 急勾配の屋根: 切妻を通りへ向けるか、棟を通りと平行にする
  if (rnd() < 0.55) {
    const rise = w * (0.62 + rnd() * 0.2);
    const zA = -s0;
    const zB = -(s0 + w);
    const zM = -(s0 + w / 2);
    faces(b, [[front, top, zA], [front, top, zB], [front, top + rise, zM], [front, top + rise, zM]], plaster, 'plaster');
    const x0 = out(0.55);
    const x1 = side * 13.1;
    for (const [z, dz] of [[zA, 0.18], [zB, -0.18]] as const) {
      faces(b, [[x0, top - 0.15, z + dz], [x1, top - 0.15, z + dz], [x1, top + rise + 0.12, zM], [x0, top + rise + 0.12, zM]], roof, 'roof');
      // 破風板
      const len = Math.hypot(w / 2 + 0.18, rise + 0.27);
      b.box(0.14, 0.2, len, x0, top + rise / 2, (z + dz + zM) / 2, BEAM, 'wood', Math.sign(dz) * Math.atan2(rise + 0.27, w / 2 + 0.18));
    }
    b.box(0.12, rise, 0.16, front - side * 0.02, top + rise / 2, zM, BEAM, 'wood');
    b.box(0.12, 0.14, w * 0.5, front - side * 0.02, top + rise * 0.48, zM, BEAM, 'wood');
    disc(b, out(0.3), top + rise * 0.25, zM, 0.34, 0.05, WINDOW, 'glass', 0, Math.PI / 2);
    disc(b, out(0.28), top + rise * 0.25, zM, 0.42, 0.05, BEAM, 'wood', 0, Math.PI / 2);
    pillar(b, x0, top + rise, zM, 0.05, 0.7, IRON, 'metal', 5);
    ball(b, x0, top + rise + 0.72, zM, 0.11, 0.11, 0.11, GOLD, 'chrome', 0);
  } else {
    const rise = 2.6 + rnd() * 1.4;
    const x0 = out(0.7);
    const xm = side * 11;
    const x1 = side * 13.2;
    for (const [from, to] of [[x0, xm], [x1, xm]] as const) {
      faces(b, [[from, top - 0.12, -s0], [from, top - 0.12, -(s0 + w)], [to, top + rise, -(s0 + w)], [to, top + rise, -s0]], roof, 'roof');
    }
    for (const z of [-s0 - 0.02, -(s0 + w) + 0.02]) faces(b, [[x0, top, z], [x1, top, z], [xm, top + rise, z], [xm, top + rise, z]], plaster, 'plaster');
    b.box(0.3, 0.2, w, xm, top + rise, -mid, '#3a2a24', 'roof');
    // 屋根窓
    const dx = out(-0.3);
    b.box(1.1, 1.1, 1.0, dx, top + 0.95, -mid, plaster, 'plaster');
    b.box(0.06, 0.7, 0.6, dx - side * 0.57, top + 0.95, -mid, WINDOW, 'glass');
    cone(b, dx, top + 1.5, -mid, 0.95, 0.9, roof, 'roof', 4, Math.PI / 4);
  }
  // 煙突
  if (rnd() < 0.5) b.box(0.7, 2.2, 0.7, side * 12, top + 1.6, -(s0 + 1), '#9c5a44', 'brick');

  // 突き出した鍛鉄の看板(絵だけで店を表す)
  if (rnd() < 0.5) {
    const z = -(s0 + 0.5);
    const x = out(1.1);
    b.tube([out(0.2), base + 0.55, z], [out(1.55), base + 0.55, z], 0.035, IRON, 'metal', 6);
    b.tube([out(0.2), base - 0.1, z], [out(1.0), base + 0.52, z], 0.025, IRON, 'metal', 5);
    for (const d of [-0.3, 0.3]) b.tube([x + d, base + 0.55, z], [x + d, base + 0.3, z], 0.012, IRON, 'metal', 4);
    b.box(0.86, 0.72, 0.07, x, base - 0.06, z, rnd() < 0.5 ? '#2f4a2c' : '#6d2420', 'wood');
    b.box(0.94, 0.08, 0.09, x, base + 0.31, z, GOLD, 'chrome');
    const icon = Math.floor(rnd() * 3);
    if (icon === 0) disc(b, x, base - 0.06, z + 0.05, 0.22, 0.02, GOLD, 'chrome', Math.PI / 2);
    else if (icon === 1) {
      b.box(0.28, 0.36, 0.02, x, base - 0.09, z + 0.05, GOLD, 'chrome');
      b.box(0.34, 0.1, 0.02, x, base + 0.13, z + 0.05, '#f4efe2');
    } else for (const a of [-0.7, 0.7]) b.box(0.09, 0.56, 0.02, x, base - 0.06, z + 0.05, GOLD, 'chrome', 0, 0, a);
  }
}

/** 通りの頭上を渡る三角旗のガーランド */
function garland(ctx: SceneryContext, s: number, skew: number): void {
  const { stage, batch: b } = ctx;
  const y = baseHeight(stage, s) + 10.9;
  const at = (t: number): [number, number, number] => {
    const x = -8.9 + 17.8 * t;
    return [x, y - 0.75 * (1 - (x / 8.9) ** 2), -s - (t - 0.5) * skew];
  };
  const flags = 24;
  const colors = ['#c41f2c', '#2350a8', '#e8b023'];
  for (let i = 0; i < flags; i++) {
    const a = at(i / flags);
    const c = at((i + 1) / flags);
    b.tube(a, c, 0.018, '#4a3524', 'rubber', 3);
    const m = at((i + 0.5) / flags);
    const tip = [m[0], m[1] - 0.72, m[2]];
    faces(b, [at((i + 0.1) / flags), at((i + 0.9) / flags), tip, tip], colors[i % 3]!, 'paint');
  }
}

/** 旗竿と王家の旗 */
function flag(b: Batch, x: number, y: number, z: number, h: number, color: string, dir: number): void {
  pillar(b, x, y, z, 0.07, h, IRON, 'metal', 6);
  ball(b, x, y + h + 0.1, z, 0.16, 0.16, 0.16, GOLD, 'chrome', 0);
  for (let i = 0; i < 4; i++) b.box(0.52, 1.25 - i * 0.12, 0.05, x + dir * (0.3 + i * 0.5), y + h - 0.8 - i * 0.05 + Math.sin(i * 1.7) * 0.08, z + Math.sin(i * 1.3) * 0.14, color, 'fabric');
  disc(b, x + dir * 0.8, y + h - 0.82, z + 0.14, 0.24, 0.05, GOLD, 'chrome', Math.PI / 2);
}

/** 壁に垂らす王家のタペストリー。幅は z 方向(along='z')か x 方向 */
function tapestry(b: Batch, x: number, y: number, z: number, w: number, h: number, along: 'x' | 'z', color = RED): void {
  const box = (dw: number, dh: number, d: number, off: number, dy: number, tint: string, name: KindName = 'fabric') =>
    b.box(along === 'z' ? d : dw, dh, along === 'z' ? dw : d, x + (along === 'x' ? off : 0), y + dy, z + (along === 'z' ? off : 0), tint, name);
  box(w, h, 0.06, 0, -h / 2, color);
  for (const d of [-1, 1]) box(0.12, h, 0.09, d * (w / 2 - 0.1), -h / 2, GOLD, 'chrome');
  box(w + 0.3, 0.14, 0.16, 0, 0, GOLD, 'chrome');
  box(w * 0.42, h * 0.16, 0.1, 0, -h * 0.42, GOLD, 'chrome');
  for (const d of [-1, 0, 1]) box(w * 0.09, h * 0.1, 0.1, d * w * 0.16, -h * 0.3, GOLD, 'chrome');
  // 燕尾の裾
  for (const d of [-1, 1]) box(w * 0.36, h * 0.14, 0.06, d * w * 0.32, -h - h * 0.07, color);
}

/** 胸壁の凸凹を z 方向へ並べる */
function merlons(b: Batch, x: number, y: number, z0: number, z1: number, depth: number, color: string): void {
  const n = Math.max(1, Math.floor(Math.abs(z1 - z0) / 1.5));
  for (let i = 0; i < n; i++) b.box(depth, 0.8, Math.abs(z1 - z0) / n - 0.6, x, y + 0.4, z0 + ((z1 - z0) * (i + 0.5)) / n, color, 'stone');
}

// ---- 城門とお堀 ----

/** 円筒の石塔に青い円錐屋根と王家の旗 */
function tower(b: Batch, x: number, y: number, z: number, r: number, h: number, foot: number): void {
  pillar(b, x, y - foot, z, r * 1.14, foot + 1.4, WALL_DARK, 'stone', 18, 0.92);
  pillar(b, x, y, z, r, h, WALL, 'stone', 18);
  for (const t of [0.34, 0.66]) pillar(b, x, y + h * t, z, r + 0.12, 0.35, WALL_DARK, 'stone', 18);
  pillar(b, x, y + h - 0.6, z, r + 0.42, 1.0, WALL, 'stone', 18);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    b.box(0.8, 0.8, 0.45, x + Math.sin(a) * (r + 0.24), y + h + 0.8, z + Math.cos(a) * (r + 0.24), WALL, 'stone', 0, a);
  }
  // 狭間の窓
  for (const t of [0.22, 0.5, 0.82]) {
    for (const a of [-0.55, 0.2, 0.95]) {
      const dir = x > 0 ? -a : a;
      b.box(0.24, 1.2, 0.12, x + Math.sin(dir) * r, y + h * t, z + Math.cos(dir) * r, '#1a140e', 'paint', 0, dir);
    }
  }
  cone(b, x, y + h + 0.9, z, r + 0.55, r * 1.9, BLUE, 'roof', 18);
  flag(b, x, y + h + 0.9 + r * 1.9 - 0.4, z, 3.2, RED, x > 0 ? -1 : 1);
}

/** 城門(見た目だけ。当たり判定は無い) */
function gatehouse(ctx: SceneryContext): void {
  const { stage, batch: b } = ctx;
  const { s0, s1, half, spring, rise, wall } = CASTLE_GATE;
  const mid = (s0 + s1) / 2;
  const floor = baseHeight(stage, mid);
  const foot = floor - baseHeight(stage, s1) + 0.6;
  const archY = (x: number) => spring + rise * Math.sqrt(Math.max(0, 1 - (x / half) ** 2));
  const edge = 8.7;
  // 正面の輪郭: 中央の大アーチと、歩道を通る左右の潜り戸を開ける
  const shape = new THREE.Shape();
  shape.moveTo(-edge - 0.4, -foot);
  const side = (from: number, to: number) => {
    shape.lineTo(from, -foot);
    shape.lineTo(from, 3.3);
    shape.quadraticCurveTo((from + to) / 2, 4.6, to, 3.3);
    shape.lineTo(to, -foot);
  };
  side(-8.55, -6.65);
  shape.lineTo(-half, -foot);
  for (let i = 0; i <= 24; i++) {
    const x = -Math.cos((i / 24) * Math.PI) * half;
    shape.lineTo(x, archY(x));
  }
  shape.lineTo(half, -foot);
  side(6.65, 8.55);
  shape.lineTo(edge + 0.4, -foot);
  shape.lineTo(edge + 0.4, wall);
  shape.lineTo(-edge - 0.4, wall);
  shape.closePath();
  const depth = s1 - s0;
  const body = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  b.put(body, WALL, 'stone', { y: floor, z: -s1 });
  body.dispose();

  for (const [z, dir] of [[-s0, 1], [-s1, -1]] as const) {
    // アーチの縁石
    for (let i = 0; i <= 22; i++) {
      const a = (i / 22) * Math.PI;
      const x = -Math.cos(a) * half;
      const y = spring + Math.sin(a) * rise;
      const tilt = Math.atan2(rise * Math.cos(a), half * Math.sin(a));
      b.box(0.92, 0.7, 0.34, x * 1.04, floor + y + 0.3, z + dir * 0.12, i % 2 ? '#e2d8c0' : '#b9ac92', 'stone', 0, 0, tilt);
    }
    for (const x of [-half - 0.2, half + 0.2]) for (let y = 0.4; y < spring; y += 0.85) b.box(0.42, 0.8, 0.34, x, floor + y, z + dir * 0.12, '#d8cdb4', 'stone');
    // 上の帯と王家の紋章
    b.box(edge * 2 + 0.8, 0.4, 0.5, 0, floor + wall - 1.5, z + dir * 0.15, WALL_DARK, 'stone');
    const crest = floor + wall - 2.6;
    disc(b, 0, crest, z + dir * 0.18, 1.05, 0.16, GOLD, 'chrome', Math.PI / 2);
    disc(b, 0, crest, z + dir * 0.24, 0.82, 0.16, RED, 'paint', Math.PI / 2);
    for (const x of [-0.34, 0, 0.34]) cone(b, x, crest - 0.05, z + dir * 0.34, 0.15, x ? 0.42 : 0.6, GOLD, 'chrome', 4);
    b.box(0.95, 0.26, 0.14, 0, crest - 0.15, z + dir * 0.34, GOLD, 'chrome');
    for (const x of [-5.4, 5.4]) tapestry(b, x, floor + wall - 1.8, z + dir * 0.4, 1.7, 2.8, 'x');
    for (const x of [-7.6, 7.6]) tapestry(b, x, floor + 11.4, z + dir * 0.22, 1.4, 5, 'x');
    for (const x of [-2.7, 2.7]) b.box(0.28, 1.1, 0.12, x, crest, z + dir * 0.08, '#1a140e');
    // 胸壁
    for (let x = -edge; x <= edge; x += 1.6) b.box(0.9, 1, 0.7, x, floor + wall + 0.5, z - dir * 0.35, WALL, 'stone');
  }

  // 少しだけ上げた落とし格子
  const zp = -s0 - 0.7;
  // 下端はメガジャンプの視点より上
  const bottom = 13.2;
  for (let x = -5.25; x <= 5.3; x += 0.75) {
    const top = archY(x) + 0.1;
    if (top - bottom < 0.25) continue;
    b.box(0.14, top - bottom, 0.14, x, floor + (top + bottom) / 2, zp, '#3a3d44', 'metal');
    b.put(spike(), '#3a3d44', 'metal', { x, y: floor + bottom - 0.18, z: zp, rx: Math.PI });
  }
  for (const h of [13.5, 14.3]) {
    const reach = h <= spring ? half : half * Math.sqrt(1 - ((h - spring) / rise) ** 2);
    b.box(reach * 2, 0.12, 0.18, 0, floor + h, zp, '#3a3d44', 'metal');
  }

  // 左右の巨塔と城壁
  for (const d of [-1, 1]) {
    tower(b, d * 12.2, floor, -(s0 + 2.6), 3.6, 23, 9);
    b.box(17, 14 + 8, 3, d * 23.5, floor + 3, -(mid + 1), WALL, 'stone');
    b.box(17, 0.4, 3.4, d * 23.5, floor + 12.6, -(mid + 1), WALL_DARK, 'stone');
    for (let x = 16; x < 32; x += 1.7) b.box(0.9, 0.9, 3.2, d * x, floor + 14.4, -(mid + 1), WALL, 'stone');
    for (const x of [19, 26]) {
      tapestry(b, d * x, floor + 11.4, -(mid - 0.6), 2, 6, 'x', d > 0 ? RED : BLUE);
    }
    tower(b, d * 33, floor, -(mid + 1), 2.6, 17, 9);
    // 潜り戸のかがり火
    for (const x of [6.45, 8.8]) torch(ctx, d * x, floor + 3.4, -s0 + 0.35);
  }
}

let spikeGeometry: THREE.BufferGeometry | null = null;
const spike = () => (spikeGeometry ??= new THREE.ConeGeometry(0.12, 0.36, 4));

/** 鎖を輪でつなぐ */
function chain(b: Batch, from: THREE.Vector3, to: THREE.Vector3): void {
  const link = new THREE.TorusGeometry(0.25, 0.075, 5, 9);
  const dir = to.clone().sub(from);
  const n = Math.floor(dir.length() / 0.36);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.clone().normalize());
  const twist = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const one = new THREE.Vector3(1, 1, 1);
  const m = new THREE.Matrix4();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = from.clone().addScaledVector(dir, t);
    p.y -= Math.sin(t * Math.PI) * 0.6;
    m.compose(p, i % 2 ? q.clone().multiply(twist) : q, one);
    b.add(link, '#55585f', 'metal', m);
  }
  link.dispose();
}

/** 城門の手前は両脇が水堀。通りは石積みの土手になる */
function moat(ctx: SceneryContext): void {
  const { stage, batch: b, rnd } = ctx;
  const { s0, s1 } = CASTLE_GATE;
  const end = s1 + 0.5;
  const water = baseHeight(stage, s0) - 1.1;
  const bed = water - 1.5;
  for (const side of [-1, 1]) {
    faces(b, [[side * 9.6, water, -TOWN_END], [side * 30, water, -TOWN_END], [side * 30, water, -end], [side * 9.6, water, -end]], '#2a7fc4', 'gloss');
    // さざ波
    for (let i = 0; i < 34; i++) b.box(0.6 + rnd() * 1.6, 0.012, 0.07, side * (10.4 + rnd() * 18), water + 0.012, -(TOWN_END + rnd() * (end - TOWN_END - 1)), '#a9d8f0', 'gloss');
    // 土手と欄干
    for (const [a, ya, c, yc] of spans(stage, TOWN_END, s0, 3)) {
      const x = side * 9.6;
      faces(b, [[x, ya + 0.14, -a], [x, bed, -a], [x, bed, -c], [x, yc + 0.14, -c]], WALL_DARK, 'stone');
      const tilt = Math.atan2(yc - ya, c - a);
      const len = Math.hypot(c - a, yc - ya);
      b.box(0.34, 0.7, len, x, (ya + yc) / 2 + 0.45, -(a + c) / 2, WALL, 'stone', tilt);
      b.box(0.5, 0.16, len, x, (ya + yc) / 2 + 0.86, -(a + c) / 2, '#d8cdb4', 'stone', tilt);
    }
    // 対岸の石垣と芝
    b.box(1, 2.6, end - TOWN_END, side * 30.4, water - 0.6, -(TOWN_END + end) / 2, WALL, 'stone');
    b.box(16, 0.2, end - TOWN_END, side * 38.5, water + 0.6, -(TOWN_END + end) / 2, '#55743a', 'cloth');
    b.box(21, 2.6, 0.8, side * 20, water - 0.4, -TOWN_END, WALL, 'stone');
    // 跳ね橋の太い鎖
    for (const [x, y] of [[9.3, 9.5], [8.2, 12.5]] as const) {
      chain(b, new THREE.Vector3(side * x, baseHeight(stage, s0 + 5) + y, -s0 + 0.3), new THREE.Vector3(side * (x + 0.6), baseHeight(stage, 289) + 0.9, -289));
    }
    for (const s of [289, 296]) {
      pillar(b, side * 10, baseHeight(stage, s) - 0.5, -s, 0.3, 2.2, WALL, 'stone', 8);
      torch(ctx, side * 10, baseHeight(stage, s) + 2.1, -s);
    }
  }
}

// ---- 中庭 ----

/** かがり火の台。炎は後でまとめて揺らす */
const flames = new WeakMap<SceneryContext, Array<[number, number, number]>>();
function torch(ctx: SceneryContext, x: number, y: number, z: number): void {
  const b = ctx.batch;
  pillar(b, x, y - 0.55, z, 0.05, 0.55, IRON, 'metal', 6);
  pillar(b, x, y - 0.05, z, 0.12, 0.28, IRON, 'metal', 8, 2);
  disc(b, x, y + 0.22, z, 0.2, 0.05, '#ffb040', 'lamp');
  let list = flames.get(ctx);
  if (!list) flames.set(ctx, (list = []));
  list.push([x, y + 0.22, z]);
}

function fire(ctx: SceneryContext): void {
  const spots = flames.get(ctx) ?? [];
  const geometry = ctx.own(new THREE.ConeGeometry(0.22, 0.75, 7).translate(0, 0.34, 0));
  const layers = ([[0xff6a10, 1], [0xffd860, 0.6]] as const).map(([color, scale]) => {
    const material = ctx.own(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    const mesh = ctx.own(new THREE.InstancedMesh(geometry, material, spots.length));
    mesh.frustumCulled = false;
    ctx.group.add(mesh);
    return { mesh, scale };
  });
  const dummy = new THREE.Object3D();
  const flicker = (time: number) => {
    for (const { mesh, scale } of layers) {
      spots.forEach(([x, y, z], i) => {
        const k = 1 + Math.sin(time * 13 + i * 2.1) * 0.18 + Math.sin(time * 23 + i) * 0.1;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, time * 3 + i, Math.sin(time * 9 + i) * 0.1);
        dummy.scale.set(scale, scale * k, scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  flicker(0);
  ctx.animate((_sim, time) => flicker(time));
}

/** 中庭の高い城壁と、中央の真紅の絨毯 */
function courtyard(ctx: SceneryContext): void {
  const { stage, batch: b, endS } = ctx;
  const from = CASTLE_GATE.s1;
  for (const [s0, y0, s1, y1] of spans(stage, from, endS + 1, TORCH_GAP)) {
    const mid = (s0 + s1) / 2;
    const y = (y0 + y1) / 2;
    const top = Math.max(y0, y1) + 8.6;
    for (const side of [-1, 1]) {
      const face = side * 8.9;
      b.box(1.8, top - Math.min(y0, y1) + 2, s1 - s0, side * 9.8, (top + Math.min(y0, y1) - 2) / 2, -mid, WALL, 'stone');
      b.box(2.1, 0.4, s1 - s0, side * 9.8, top - 0.6, -mid, WALL_DARK, 'stone');
      merlons(b, side * 9.3, top, -s0, -s1, 0.8, WALL);
      // 控え壁
      b.box(0.5, top - y + 0.6, 0.9, side * 9.05, (top + y - 0.6) / 2, -s0, WALL_DARK, 'stone');
      tapestry(b, face - side * 0.1, y + 6.8, -mid, 2.4, 3.8, 'z');
      torch(ctx, side * 8.55, y + 3.3, -(s0 + (s1 - s0) * 0.14));
    }
  }
  // 金縁のレッドカーペット
  for (const [s0, y0, s1, y1] of spans(stage, from, stage.matS + 1.2, 3)) {
    for (const [a, c, lift, color, name] of [
      [-2.2, 2.2, 0.02, '#b0101e', 'fabric'],
      [-2.2, -1.96, 0.028, GOLD, 'chrome'],
      [1.96, 2.2, 0.028, GOLD, 'chrome'],
      [-1.72, -1.64, 0.028, GOLD, 'chrome'],
      [1.64, 1.72, 0.028, GOLD, 'chrome'],
    ] as const) {
      faces(b, [[a, y0 + lift, -s0], [c, y0 + lift, -s0], [c, y1 + lift, -s1], [a, y1 + lift, -s1]], color, name);
    }
  }
  // 絨毯の両脇の金の支柱
  for (let s = from + 6; s < stage.matS - 6; s += 6) {
    for (const x of [-ROAD_HALF - 2.4, ROAD_HALF + 2.4]) {
      pillar(b, x, baseHeight(stage, s), -s, 0.07, 1.1, GOLD, 'chrome', 8);
      ball(b, x, baseHeight(stage, s) + 1.18, -s, 0.13, 0.13, 0.13, GOLD, 'chrome', 0);
    }
  }
}

// ---- 景色 ----

function scenery(ctx: SceneryContext): void {
  const { stage, batch: b, rnd, endS, endY } = ctx;
  for (const side of [-1, 1]) {
    let s = -28;
    while (s < TOWN_END - 3) {
      const s1 = TOWN_END - s < 12 ? TOWN_END : s + 5.2 + rnd() * 3;
      house(ctx, side, s, s1);
      s = s1 + 0.04;
    }
  }
  terrain(ctx, -30, TOWN_END, 12.9, '#5c7a3c', 'cloth', 0);
  terrain(ctx, CASTLE_GATE.s1 + 0.5, endS + 24, 10.6, '#5c7a3c', 'cloth', 0);
  // 町の奥にも屋根を重ねる
  for (let s = -20; s < TOWN_END - 8; s += 8) {
    for (const side of [-1, 1]) {
      const x = side * (17 + rnd() * 18);
      const y = baseHeight(stage, s + 3);
      const h = 4 + rnd() * 5;
      b.box(4.4, h + 3, 4.4, x, y + h / 2 - 1.5, -s, PLASTERS[Math.floor(rnd() * PLASTERS.length)]!, 'plaster');
      cone(b, x, y + h, -s, 3.6, 3 + rnd() * 2, ROOFS[Math.floor(rnd() * ROOFS.length)]!, 'roof', 4, Math.PI / 4);
    }
  }
  for (let s = 10, i = 0; s < TOWN_END - 6; s += 13, i++) garland(ctx, s, i % 2 ? 3 : -3);

  moat(ctx);
  gatehouse(ctx);
  courtyard(ctx);
  palaceKeep(ctx);
  fire(ctx);

  // ---- 遠景: 山並みと丘の上の城 ----
  for (let i = 0; i < 20; i++) {
    const side = i % 2 ? 1 : -1;
    const far = i < 7;
    const x = far ? (i - 3) * 75 + 20 : side * (90 + rnd() * 70);
    const s = far ? stage.matS + 270 + rnd() * 60 : (i / 20) * (stage.matS + 160) + 10;
    const r = (far ? 70 : 38) + rnd() * 26;
    const h = r * (0.55 + rnd() * 0.35);
    cone(b, x, endY - 10, -s, r, h, far ? '#6e7f9a' : '#54704a', 'cloth', 8, rnd() * 3);
    if (far) cone(b, x, endY - 10 + h * 0.68, -s, r * 0.325, h * 0.325, '#eef1fa', 'cloth', 8, rnd() * 3);
  }
  const fx = -62;
  const fz = -(stage.matS + 130);
  cone(b, fx, endY - 10, fz, 40, 26, '#4e6a40', 'cloth', 10);
  b.box(22, 14, 10, fx, endY + 18, fz, '#d8d0bc', 'stone');
  for (const [dx, h, r] of [[-13, 26, 3.4], [13, 26, 3.4], [-5, 34, 2.6], [6, 38, 3]] as const) {
    pillar(b, fx + dx, endY + 8, fz, r, h - 8, '#e4dcc8', 'stone', 10);
    cone(b, fx + dx, endY + h, fz, r + 0.7, r * 2.6, BLUE, 'roof', 10);
  }
}

// ---- 王宮(ゴール) ----

/** アーチ形のステンドグラス窓(手前向き) */
function stained(b: Batch, x: number, y: number, z: number, w: number, h: number): void {
  const colors = ['#2a62c8', '#c02838', '#e8b023', '#2e8a5a', '#7a3ea8'];
  const cols = 3;
  const rows = Math.max(2, Math.round(h / (w / cols)));
  for (let i = 0; i < cols; i++) {
    for (let k = 0; k < rows; k++) {
      b.box(w / cols, h / rows, 0.06, x - w / 2 + (w / cols) * (i + 0.5), y + (h / rows) * (k + 0.5), z, colors[(i * 2 + k * 3) % colors.length]!, 'gloss');
    }
    if (i) b.box(0.05, h, 0.1, x - w / 2 + (w / cols) * i, y + h / 2, z + 0.02, IRON, 'metal');
  }
  for (let k = 1; k < rows; k++) b.box(w, 0.04, 0.1, x, y + (h / rows) * k, z + 0.02, IRON, 'metal');
  disc(b, x, y + h, z, w / 2, 0.06, colors[0]!, 'gloss', Math.PI / 2);
  disc(b, x, y + h + w * 0.18, z + 0.04, w * 0.16, 0.04, '#e8b023', 'lamp', Math.PI / 2);
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI;
    b.box(w * 0.19, 0.2, 0.16, x - Math.cos(a) * (w / 2 + 0.1), y + h + Math.sin(a) * (w / 2 + 0.1), z + 0.03, '#e8dfc6', 'stone', 0, 0, Math.PI / 2 - a);
  }
  for (const d of [-1, 1]) b.box(0.2, h, 0.16, x + d * (w / 2 + 0.1), y + h / 2, z + 0.03, '#e8dfc6', 'stone');
  b.box(w + 0.6, 0.18, 0.28, x, y - 0.08, z + 0.05, '#e8dfc6', 'stone');
}

/** 家の奥にそびえる本丸。当たり判定の無い装飾なので奥へだけ伸ばす */
function palaceKeep(ctx: SceneryContext): void {
  const { stage, batch: b, endY: y } = ctx;
  const hx = stage.matX;
  const z = -(stage.matS + HOUSE_FRONT + 8.4);
  const face = z + 2;
  b.box(20, 14, 4, hx, y + 7, z, '#d6ccb6', 'stone');
  for (const h of [5.6, 12.4]) b.box(20.4, 0.45, 4.4, hx, y + h, z, '#efe6d0', 'stone');
  for (let x = -9.5; x <= 9.5; x += 1.6) b.box(0.9, 0.9, 0.8, hx + x, y + 14.4, face - 0.4, '#d6ccb6', 'stone');
  stained(b, hx, y + 7, face + 0.04, 3, 3.4);
  for (const x of [-6.6, -3.8, 3.8, 6.6]) stained(b, hx + x, y + 7, face + 0.04, 1.6, 2.8);
  for (const x of [-8.6, 8.6]) tapestry(b, hx + x, y + 11.6, face + 0.14, 1.6, 4.6, 'x');
  for (const x of [-5.2, 5.2]) tapestry(b, hx + x, y + 11.9, face + 0.14, 1.1, 3.4, 'x', BLUE);
  // バルコニー
  b.box(6, 0.35, 1.2, hx, y + 6.5, face + 0.6, '#efe6d0', 'stone');
  b.box(6, 0.12, 0.14, hx, y + 7.5, face + 1.14, GOLD, 'chrome');
  for (let x = -2.9; x <= 2.91; x += 0.36) b.box(0.08, 0.85, 0.08, hx + x, y + 7.06, face + 1.14, '#efe6d0', 'stone');
  // 金の王家の紋章
  disc(b, hx, y + 12.9, face + 0.12, 1.2, 0.16, GOLD, 'chrome', Math.PI / 2);
  disc(b, hx, y + 12.9, face + 0.2, 0.92, 0.16, BLUE, 'paint', Math.PI / 2);
  for (const x of [-0.42, 0, 0.42]) cone(b, hx + x, y + 12.8, face + 0.36, 0.2, x ? 0.55 : 0.8, GOLD, 'chrome', 4);
  b.box(1.2, 0.34, 0.16, hx, y + 12.72, face + 0.32, GOLD, 'chrome');
  // 尖塔
  for (const d of [-1, 1]) {
    tower(b, hx + d * 11.6, y, z, 2.4, 18, 1);
    tower(b, hx + d * 5.4, y + 6, z - 3, 1.5, 15, 1);
  }
  pillar(b, hx, y + 8, z - 4, 2.6, 16, '#e0d7c2', 'stone', 12);
  cone(b, hx, y + 24, z - 4, 3.2, 8, BLUE, 'roof', 12);
  stained(b, hx, y + 17, z - 1.34, 1.4, 2.6);
  flag(b, hx, y + 31.4, z - 4, 3, RED, 1);
}

/** 王宮の正面。壁と屋根は物理の家に合わせる */
function goal(ctx: SceneryContext): void {
  const { stage, batch: b, endY } = ctx;
  const hx = stage.matX;
  const front = stage.matS + HOUSE_FRONT;
  b.box(10, 3.6, 6, hx, endY + 1.8, -(front + 3), '#ddd2ba', 'stone');
  b.box(10.14, 0.6, 6.14, hx, endY + 0.3, -(front + 3), WALL_DARK, 'stone');
  b.box(10.2, 0.24, 0.3, hx, endY + 3.52, -front, '#efe6d0', 'stone');
  for (const x of [-4.8, -2.2, 2.2, 4.8]) {
    b.box(0.42, 3.6, 0.22, hx + x, endY + 1.8, -front + 0.03, '#efe6d0', 'stone');
    b.box(0.6, 0.22, 0.34, hx + x, endY + 3.3, -front + 0.06, GOLD, 'chrome');
  }
  // アーチの大扉
  b.box(2.2, 1.9, 0.12, hx, endY + 0.95, -front + 0.03, '#5a331c', 'wood');
  disc(b, hx, endY + 1.9, -front + 0.03, 1.1, 0.11, '#5a331c', 'wood', Math.PI / 2);
  b.box(0.06, 2.9, 0.05, hx, endY + 1.45, -front + 0.12, BEAM, 'wood');
  for (const h of [0.45, 1.35]) for (const x of [-0.55, 0.55]) b.box(0.9, 0.09, 0.05, hx + x, endY + h, -front + 0.12, IRON, 'metal');
  for (const x of [-0.16, 0.16]) disc(b, hx + x, endY + 1.15, -front + 0.16, 0.08, 0.06, GOLD, 'chrome', Math.PI / 2);
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI;
    b.box(0.36, 0.26, 0.24, hx - Math.cos(a) * 1.26, endY + 1.9 + Math.sin(a) * 1.26, -front + 0.06, '#efe6d0', 'stone', 0, 0, Math.PI / 2 - a);
  }
  for (const x of [-1.26, 1.26]) b.box(0.28, 1.9, 0.24, hx + x, endY + 0.95, -front + 0.06, '#efe6d0', 'stone');
  b.box(3, 0.14, 0.9, hx, endY + 0.08, -front + 0.45, '#b7ad98', 'stone');
  // 王様の赤いマントが映えるように、扉の両脇は青い垂れ幕
  for (const x of [-3.5, 3.5]) tapestry(b, hx + x, endY + 3.2, -front + 0.08, 1.5, 2.3, 'x', BLUE);
  // 青い瓦の屋根(当たり判定と同じ勾配)
  const pitch = 0.38;
  const slope = 3.4 / Math.cos(pitch);
  for (const dir of [1, -1]) {
    b.box(11, 0.3, slope, hx, endY + 3.6 + Math.tan(pitch) * 1.7, -(front + 3 - dir * 1.7), '#41557e', 'roof', dir * pitch);
    b.box(11.1, 0.14, 0.2, hx, endY + 3.66, -(front + 3 - dir * 3.5), GOLD, 'chrome', dir * pitch);
  }
  const ridge = endY + 3.75 + Math.tan(pitch) * 3.4;
  b.box(11.1, 0.22, 0.36, hx, ridge, -(front + 3), GOLD, 'chrome');
  for (let x = -5.4; x <= 5.4; x += 1.35) cone(b, hx + x, ridge + 0.1, -(front + 3), 0.12, 0.45, GOLD, 'chrome', 4);
  const gableH = Math.tan(pitch) * 3;
  for (const x of [hx - 4.98, hx + 4.98]) {
    faces(b, [[x, endY + 3.6, -front], [x, endY + 3.6, -(front + 6)], [x, endY + 3.6 + gableH, -(front + 3)], [x, endY + 3.6 + gableH, -(front + 3)]], '#ddd2ba', 'stone');
  }
  const sign = ctx.own(signTexture('PIZZA FOR THE KING!', '#8f1220', '#ffd970'));
  const board = new THREE.Mesh(
    ctx.own(new THREE.PlaneGeometry(5.6, 1.1)),
    ctx.own(new THREE.MeshStandardMaterial({ map: sign, roughness: 0.45, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.3 })),
  );
  // 軒に隠れないように、軒先の上へ立てる
  board.position.set(hx, endY + 4.25, -front + 0.55);
  ctx.group.add(board);
  b.box(5.9, 1.34, 0.08, hx, endY + 4.25, -front + 0.49, GOLD, 'chrome');
  for (const x of [-2.6, 2.6]) b.box(0.16, 0.5, 0.16, hx + x, endY + 3.6, -front + 0.45, GOLD, 'chrome');
}

// ---- 歩道の小物(当たり判定は stages.ts のまま) ----

/** 樽。x 軸方向へ寝かせる */
function barrel(b: Batch, x: number, y: number, z: number, r: number, len: number): void {
  b.tube([x - len / 2, y, z], [x, y, z], r * 0.82, '#8a5a30', 'wood', 12, r);
  b.tube([x, y, z], [x + len / 2, y, z], r, '#8a5a30', 'wood', 12, r * 0.82);
  for (const t of [-0.36, -0.14, 0.14, 0.36]) disc(b, x + t * len, y, z, r * (Math.abs(t) > 0.2 ? 0.93 : 1.0), 0.06, IRON, 'metal', 0, Math.PI / 2);
}

function obstacle(ctx: SceneryContext, o: Obstacle, y: number): void {
  const b = ctx.batch;
  const side = Math.sign(o.x);
  const z = -o.s;
  if (o.kind === 'lamp') {
    pillar(b, o.x, y, z, 0.16, 0.5, IRON, 'metal', 8, 0.6);
    pillar(b, o.x, y + 0.5, z, 0.075, 2.9, IRON, 'metal', 8, 0.7);
    for (const d of [-1, 1]) b.tube([o.x, y + 3.0, z], [o.x + d * 0.28, y + 3.42, z], 0.025, IRON, 'metal', 5);
    b.box(0.3, 0.42, 0.3, o.x, y + 3.64, z, '#ffd98a', 'lamp');
    for (const dx of [-0.17, 0.17]) for (const dz of [-0.17, 0.17]) b.box(0.035, 0.46, 0.035, o.x + dx, y + 3.64, z + dz, IRON, 'metal');
    cone(b, o.x, y + 3.86, z, 0.3, 0.26, IRON, 'metal', 4, Math.PI / 4);
    ball(b, o.x, y + 4.14, z, 0.05, 0.07, 0.05, GOLD, 'chrome', 0);
  } else if (o.kind === 'pole') {
    pillar(b, o.x, y - 0.2, z, 0.13, 0.8, WALL_DARK, 'stone', 8);
    pillar(b, o.x, y, z, 0.085, 8.6, '#5c3a22', 'wood', 8, 0.8);
    ball(b, o.x, y + 8.66, z, 0.15, 0.15, 0.15, GOLD, 'chrome', 0);
    b.box(1.2, 0.08, 0.08, o.x + side * 0.6, y + 8.1, z, IRON, 'metal');
    tapestry(b, o.x + side * 0.65, y + 8, z, 0.95, 3, 'x', Math.round(o.s / 31) % 2 ? RED : BLUE);
  } else if (o.kind === 'bollard') {
    pillar(b, o.x, y, z, 0.12, 0.74, WALL, 'stone', 8, 0.82);
    ball(b, o.x, y + 0.82, z, 0.13, 0.12, 0.13, '#d8cdb4', 'stone');
  } else if (o.kind === 'dumpster') {
    // ワイン樽積み
    for (const dz of [-0.48, 0.48]) barrel(b, o.x, y + 0.44, z + dz, 0.44, 0.98);
    barrel(b, o.x, y + 1.06, z, 0.38, 0.9);
    for (const dz of [-0.95, 0.95]) b.box(0.9, 0.14, 0.14, o.x, y + 0.07, z + dz, BEAM, 'wood');
  } else if (o.kind === 'newsbox') {
    // 市場の木箱と野菜
    b.box(0.46, 0.5, 0.52, o.x, y + 0.26, z, '#a87a44', 'wood');
    b.box(0.46, 0.36, 0.5, o.x, y + 0.72, z, '#b98a52', 'wood');
    for (const h of [0.1, 0.42, 0.6, 0.86]) b.box(0.48, 0.05, 0.54, o.x, y + h, z, '#6b4526', 'wood');
    for (let i = 0; i < 6; i++) ball(b, o.x + (i % 2) * 0.18 - 0.09, y + 0.96, z - 0.16 + (i % 3) * 0.16, 0.09, 0.09, 0.09, ['#c8302a', '#e89a20', '#6a9a30'][i % 3]!, 'gloss', 0);
  } else if (o.kind === 'hydrant') {
    // 石の水場
    pillar(b, o.x, y, z, 0.17, 0.5, WALL, 'stone', 8, 0.75);
    pillar(b, o.x, y + 0.5, z, 0.14, 0.24, '#d8cdb4', 'stone', 10, 1.4);
    disc(b, o.x, y + 0.745, z, 0.17, 0.02, '#3d8ec8', 'glass');
    pillar(b, o.x, y + 0.72, z, 0.04, 0.18, IRON, 'metal', 6);
  } else if (o.kind === 'tree') {
    disc(b, o.x, y + 0.14, z, 0.62, 0.28, WALL, 'stone');
    tree(b, o.x, y, z, ctx.rnd, ctx.leaves, ctx.leafTints);
  }
}

// ---- 仕掛けの見た目 ----

/** 干し草と樽を積んだ荷馬車 */
function cart(b: Batch, x: number, y: number, z: number, rnd: Rnd): void {
  b.box(1.8, 0.16, 3.5, x, y + 0.68, z, '#7a4f2c', 'wood');
  for (const dx of [-0.88, 0.88]) {
    for (const h of [0.95, 1.2]) b.box(0.08, 0.1, 3.5, x + dx, y + h, z, '#8a5d34', 'wood');
    for (let k = -1.6; k <= 1.61; k += 0.8) b.box(0.09, 0.6, 0.09, x + dx, y + 0.98, z + k, BEAM, 'wood');
  }
  for (const dx of [-0.98, 0.98]) {
    for (const dz of [-1.25, 1.25]) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const n = ((i + 1) / 12) * Math.PI * 2;
        b.tube([x + dx, y + 0.48 + Math.sin(a) * 0.45, z + dz + Math.cos(a) * 0.45], [x + dx, y + 0.48 + Math.sin(n) * 0.45, z + dz + Math.cos(n) * 0.45], 0.065, BEAM, 'wood', 5);
        if (i % 2 === 0) b.tube([x + dx, y + 0.48, z + dz], [x + dx, y + 0.48 + Math.sin(a) * 0.45, z + dz + Math.cos(a) * 0.45], 0.03, '#8a5d34', 'wood', 4);
      }
      disc(b, x + dx, y + 0.48, z + dz, 0.11, 0.18, IRON, 'metal', 0, Math.PI / 2);
    }
  }
  b.tube([x, y + 0.66, z + 1.75], [x, y + 0.2, z + 2.1], 0.07, BEAM, 'wood', 6);
  for (let i = 0; i < 9; i++) {
    ball(b, x + (rnd() - 0.5) * 0.9, y + 1.0 + rnd() * 0.2, z - 1.2 + rnd() * 1.6, 0.55, 0.34, 0.55, rnd() < 0.5 ? '#d9ae44' : '#c8982f', 'fabric');
  }
  for (const dx of [-0.42, 0.42]) barrel(b, x + dx, y + 1.08, z + 1.2, 0.34, 0.76);
}

/** 市場のストライプ傘 */
function parasol(canopy: Batch, index: number): void {
  const [a, b] = index % 2 ? [BLUE, '#e8b023'] : ['#b81e28', '#f1ead8'];
  for (let k = 0; k < 12; k++) {
    const tint = k % 2 ? b : a;
    const slice = new THREE.ConeGeometry(1.8, 0.78, 2, 1, true, (k * Math.PI) / 6, Math.PI / 6);
    canopy.put(slice, tint, 'fabric', { y: 0.24 });
    slice.dispose();
    const skirt = new THREE.CylinderGeometry(1.8, 1.8, 0.2, 2, 1, true, (k * Math.PI) / 6, Math.PI / 6);
    canopy.put(skirt, tint, 'fabric', { y: -0.25 });
    skirt.dispose();
    const angle = ((k + 0.5) * Math.PI) / 6;
    cone(canopy, Math.sin(angle) * 1.74, -0.55, Math.cos(angle) * 1.74, 0.2, 0.22, k % 2 ? a : b, 'fabric', 4, angle);
    const rib = (k * Math.PI) / 6;
    canopy.tube([0, 0.56, 0], [Math.sin(rib) * 1.76, -0.14, Math.cos(rib) * 1.76], 0.018, '#5c3a22', 'wood', 4);
  }
  cone(canopy, 0, 0.62, 0, 0.09, 0.34, GOLD, 'chrome', 6);
}

/** 王都の噴水の中央柱(外側の縁は level が作る) */
function fountain(b: Batch, x: number, y: number, z: number): void {
  pillar(b, x, y, z, 0.42, 1.25, '#d8cfbc', 'stone', 8, 0.6);
  pillar(b, x, y + 1.15, z, 0.5, 0.32, '#c9bfab', 'stone', 12, 1.9);
  pillar(b, x, y + 1.45, z, 0.16, 0.4, '#d8cfbc', 'stone', 8);
  ball(b, x, y + 1.98, z, 0.2, 0.2, 0.2, GOLD, 'chrome');
}

/** 石畳の段差 */
function step(b: Batch, s0: number, y0: number, y1: number): void {
  b.box(ROAD_HALF * 2, 0.1, 0.4, 0, y0, -s0 + 0.1, '#d8cdb4', 'stone');
  b.box(ROAD_HALF * 2, y0 - y1, 0.1, 0, (y0 + y1) / 2 - 0.05, -s0 - 0.28, WALL_DARK, 'stone');
}

// ---- 王様 ----

function customer() {
  const c = createCustomer({ shirt: '#8f1020', pants: '#5a0c16', hair: '#e8e4da', skin: '#d99c75', shoes: '#2a140a', cut: 'short', extra: 'none', accent: '#8f1020' });
  const lathe = (profile: Array<[number, number]>, seg: number) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const m = new Model();
  // 長い衣
  m.add(lathe([[0.27, 0.08], [0.2, 0.6], [0.15, 1.0], [0.16, 1.06]], 18), '#8f1020', 'cloth', 0, 0, 0, 0, 0, 0, 1, 1, 0.74);
  m.add(new THREE.BoxGeometry(0.09, 0.95, 0.02), '#f6f2e8', 'cloth', 0, 0.55, -0.175, 0.1);
  m.add(new THREE.TorusGeometry(0.158, 0.026, 8, 24), GOLD, 'chrome', 0, 1.04, 0, Math.PI / 2, 0, 0, 1.02, 0.74, 1);
  // 真紅のマント(背中側だけの筒)と白い毛皮の縁取り
  m.add(new THREE.CylinderGeometry(0.23, 0.55, 1.34, 20, 1, true, -1.9, 3.8), '#c0101f', 'cloth', 0, 0.76, 0.03);
  m.add(new THREE.TorusGeometry(0.19, 0.072, 10, 24), '#f6f2e8', 'cloth', 0, 1.42, 0.01, Math.PI / 2 + 0.1, 0, 0, 1.18, 0.86, 1);
  m.add(new THREE.TorusGeometry(0.55, 0.045, 8, 28, 3.8), '#f6f2e8', 'cloth', 0, 0.1, 0.03, Math.PI / 2, 0, Math.PI / 2 - 1.9);
  for (const side of [-1, 1]) {
    const a = side * 1.9;
    m.tube([Math.sin(a) * 0.23, 1.42, 0.03 + Math.cos(a) * 0.23], [Math.sin(a) * 0.55, 0.1, 0.03 + Math.cos(a) * 0.55], 0.042, '#f6f2e8', 'cloth');
  }
  for (let i = 0; i < 11; i++) {
    const a = -2.6 + i * 0.52;
    m.add(new THREE.SphereGeometry(0.018, 6, 5), '#17171a', 'cloth', Math.sin(a) * 0.23, 1.46, -Math.cos(a) * 0.19);
  }
  // 胸の飾り
  m.add(new THREE.SphereGeometry(0.045, 10, 8), GOLD, 'chrome', 0, 1.3, -0.15);
  // 白ひげと口ひげ
  m.add(new THREE.ConeGeometry(0.098, 0.27, 12), '#f8f6f0', 'cloth', 0, 1.46, -0.105, Math.PI - 0.18, 0, 0, 1, 1, 0.62);
  m.add(new THREE.SphereGeometry(0.075, 12, 9), '#f8f6f0', 'cloth', 0, 1.56, -0.08, 0, 0, 0, 1.25, 0.8, 0.7);
  for (const side of [-1, 1]) m.add(new THREE.CapsuleGeometry(0.017, 0.07, 4, 8), '#f8f6f0', 'cloth', side * 0.045, 1.598, -0.118, 0, 0, Math.PI / 2 + side * 0.35);
  // 黄金の王冠
  m.add(new THREE.CylinderGeometry(0.118, 0.112, 0.075, 20, 1, true), GOLD, 'chrome', 0, 1.77, 0.005);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    m.add(new THREE.ConeGeometry(0.034, 0.1, 4), GOLD, 'chrome', Math.sin(a) * 0.112, 1.85, 0.005 - Math.cos(a) * 0.112);
    m.add(new THREE.SphereGeometry(0.016, 6, 5), GOLD, 'chrome', Math.sin(a) * 0.112, 1.91, 0.005 - Math.cos(a) * 0.112);
    m.add(new THREE.SphereGeometry(0.019, 6, 5), i % 2 ? '#2350a8' : '#c41f2c', 'gloss', Math.sin(a) * 0.12, 1.77, 0.005 - Math.cos(a) * 0.12);
  }
  m.add(new THREE.SphereGeometry(0.105, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#a5141f', 'cloth', 0, 1.76, 0.005, 0, 0, 0, 1, 0.8, 1);
  return dress(c, 1.45, m.build(), (side) => {
    const extra = new Model();
    extra.add(new THREE.CylinderGeometry(0.062, 0.062, 0.07, 10), '#f6f2e8', 'cloth', 0, -0.5, 0);
    // 右手の王笏。腕を振り上げると先が上を向く
    if (side > 0) {
      extra.tube([0, -0.42, -0.03], [0, -1.12, -0.03], 0.022, GOLD, 'chrome');
      extra.add(new THREE.SphereGeometry(0.075, 14, 10), GOLD, 'chrome', 0, -1.18, -0.03);
      extra.add(new THREE.OctahedronGeometry(0.06), '#d8202c', 'gloss', 0, -1.3, -0.03);
      extra.add(new THREE.TorusGeometry(0.075, 0.012, 6, 16), GOLD, 'chrome', 0, -1.18, -0.03, Math.PI / 2);
    }
    return extra.build();
  });
}

export const castle: ThemeKit = {
  road: castleRoadSurface,
  paving: { kind: 'stone', walk: '#b5a58a', curb: ['#d6c9ae', '#bfb296', '#cabca0'], post: ['#3a3d44', 'metal'] },
  step,
  scenery,
  obstacle,
  cart,
  parasol,
  fountain,
  goal,
  customer,
  cheer: 0.9,
};
