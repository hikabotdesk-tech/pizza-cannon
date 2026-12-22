/** 世界観つきステージ(神社・城下町)の共通の型と造形の部品。静的な形はすべて Batch へ積む */
import * as THREE from 'three';
import { baseHeight, type Obstacle, type Stage, type Theme } from '../core/stages.ts';
import type { Sim } from '../sim/sim.ts';
import type { Batch } from './batch.ts';
import { castle } from './castle.ts';
import type { KindName } from './materials.ts';
import type { CustomerModel } from './models.ts';
import type { Rnd } from './props.ts';
import { shrine } from './shrine.ts';
import type { Surface } from './textures.ts';

export interface SceneryContext {
  stage: Stage;
  batch: Batch;
  rnd: Rnd;
  group: THREE.Group;
  endS: number;
  endY: number;
  /** 葉のカードの位置と色(level がまとめて InstancedMesh にする) */
  leaves: THREE.Matrix4[];
  leafTints: THREE.Color[];
  /** ステージと一緒に破棄する */
  own<T extends { dispose(): void }>(resource: T): T;
  animate(update: (sim: Sim, time: number) => void): void;
}

export interface ThemeKit {
  road(): Surface;
  paving: {
    kind: KindName;
    walk: string;
    curb: readonly string[];
    /** 電線の支柱 */
    post: [string, KindName];
  };
  /** 段差の見た目 */
  step(batch: Batch, s0: number, y0: number, y1: number, rnd: Rnd): void;
  scenery(ctx: SceneryContext): void;
  obstacle(ctx: SceneryContext, o: Obstacle, y: number): void;
  /** 駐車車両と同じ当たり判定(幅2 × 高さ1.4 × 長さ4.2)に置く荷車 */
  cart(batch: Batch, x: number, y: number, z: number, rnd: Rnd): void;
  parasol(canopy: Batch, index: number): void;
  fountain(batch: Batch, x: number, y: number, z: number): void;
  /** ゴールの建物。壁面と屋根は物理の家(幅10 × 高さ3.6 × 奥行き6)に合わせる */
  goal(ctx: SceneryContext): void;
  customer(): CustomerModel;
  /** 届いたときに注文客が跳ねる高さ */
  cheer: number;
}

export const themeKit = (theme: Theme): ThemeKit | null => (theme === 'shrine' ? shrine : theme === 'castle' ? castle : null);

// ---- 形の部品 ----

/** 頂点配列から面を作る(quads: 4点ずつ) */
export function quads(points: number[][], uvs?: number[][]): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  for (let i = 0; i + 3 < points.length; i += 4) {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(...points[i + k]!);
      uv.push(...(uvs ? uvs[i + k]! : [0, 0]));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** 面の集まりを1回で積む */
export function faces(batch: Batch, points: number[][], color: string, name: KindName): void {
  const g = quads(points);
  batch.add(g, color, name);
  g.dispose();
}

/** 区間 [from, to] を路面の折れ線の頂点で分けた [s0, y0, s1, y1] の並び */
export function spans(stage: Stage, from: number, to: number, step = Infinity): Array<[number, number, number, number]> {
  const cuts = [from, ...stage.profile.map((p) => p[0]).filter((s) => s > from && s < to), to];
  const out: Array<[number, number, number, number]> = [];
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1]!;
    const b = cuts[i]!;
    const n = Math.max(1, Math.ceil((b - a) / step));
    for (let k = 0; k < n; k++) {
      const s0 = a + ((b - a) * k) / n;
      const s1 = a + ((b - a) * (k + 1)) / n;
      out.push([s0, baseHeight(stage, s0), s1, baseHeight(stage, s1)]);
    }
  }
  return out;
}

/** 道の両脇の地面。下り坂に沿わせて、建物や木の下に空が抜けないようにする */
export function terrain(ctx: SceneryContext, from: number, to: number, inner: number, color: string, name: KindName, lift = 0.1): void {
  for (const [s0, y0, s1, y1] of spans(ctx.stage, from, to)) {
    for (const side of [-1, 1]) {
      const a = side * inner;
      const b = side * 46;
      faces(ctx.batch, [[a, y0 + lift, -s0], [b, y0 + lift, -s0], [b, y1 + lift, -s1], [a, y1 + lift, -s1]], color, name);
      // 外側の崖
      faces(ctx.batch, [[b, y0 + lift, -s0], [b, ctx.endY - 8, -s0], [b, ctx.endY - 8, -s1], [b, y1 + lift, -s1]], color, name);
    }
  }
}

const cache = new Map<string, THREE.BufferGeometry>();
/** 単位寸法の形を使い回す */
function unit(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g;
}

/** 底面中心 (x, y, z) の円柱。top は上面の半径の比 */
export function pillar(batch: Batch, x: number, y: number, z: number, r: number, h: number, color: string, name: KindName, seg = 12, top = 1): void {
  batch.put(unit(`cyl${seg}:${top}`, () => new THREE.CylinderGeometry(top, 1, 1, seg)), color, name, { x, y: y + h / 2, z, sx: r, sy: h, sz: r });
}

/** 底面中心 (x, y, z) の円錐 */
export function cone(batch: Batch, x: number, y: number, z: number, r: number, h: number, color: string, name: KindName, seg = 10, ry = 0): void {
  batch.put(unit(`cone${seg}`, () => new THREE.ConeGeometry(1, 1, seg)), color, name, { x, y: y + h / 2, z, ry, sx: r, sy: h, sz: r });
}

export function ball(batch: Batch, x: number, y: number, z: number, rx: number, ry: number, rz: number, color: string, name: KindName, detail = 1): void {
  batch.put(unit(`ico${detail}`, () => new THREE.IcosahedronGeometry(1, detail)), color, name, { x, y, z, sx: rx, sy: ry, sz: rz });
}

/**
 * 反りのある入母屋屋根。棟は z 軸(along)か x 軸方向。
 * half は棟と平行な軒の半分、depth は棟と直角の軒の半分、rise は軒から棟までの高さ
 */
export function hipRoof(
  batch: Batch,
  x: number,
  y: number,
  z: number,
  half: number,
  depth: number,
  rise: number,
  along: 'x' | 'z',
  tile: string,
  gable: string,
  ridge: string,
): void {
  const at = (u: number, h: number, v: number): number[] => (along === 'z' ? [x + v, y + h, z + u] : [x + u, y + h, z + v]);
  // [棟方向の半分, 直角方向の半分, 高さ] を軒先から棟へ
  const rings: Array<[number, number, number]> = [
    [half + 0.5, depth + 0.5, 0.2],
    [half, depth, 0],
    [half - depth * 0.45, depth * 0.55, rise * 0.34],
    [half - depth * 0.5, 0, rise],
  ];
  for (let i = 1; i < rings.length; i++) {
    const [a0, d0, h0] = rings[i - 1]!;
    const [a1, d1, h1] = rings[i]!;
    for (const s of [-1, 1]) {
      faces(batch, [at(-a0, h0, s * d0), at(a0, h0, s * d0), at(a1, h1, s * d1), at(-a1, h1, s * d1)], tile, 'roof');
      // 端は、下の段が隅棟、いちばん上の段が切妻の白壁になる
      const end = i === rings.length - 1;
      faces(batch, [at(s * a0, h0, -d0), at(s * a0, h0, d0), at(s * a1, h1, d1), at(s * a1, h1, -d1)], end ? gable : tile, end ? 'plaster' : 'roof');
    }
  }
  // 軒裏と棟
  faces(batch, [at(-half, -0.02, -depth), at(half, -0.02, -depth), at(half, -0.02, depth), at(-half, -0.02, depth)], '#4a2e1e', 'wood');
  const len = (half - depth * 0.5) * 2 + 0.3;
  batch.box(along === 'z' ? 0.34 : len, 0.3, along === 'z' ? len : 0.34, x, y + rise + 0.1, z, ridge, 'roof');
}

/** 両腕を持つ注文客へ、世界観の衣装を足す(座標は人物の原点・前方 -z) */
export function dress(customer: CustomerModel, scale: number, body: THREE.Group, arm?: (side: number) => THREE.Group | null): CustomerModel {
  customer.root.add(body);
  customer.arms.forEach((a, i) => {
    const extra = arm?.(i === 0 ? -1 : 1);
    if (extra) a.add(extra);
  });
  customer.root.scale.setScalar(scale);
  return customer;
}
