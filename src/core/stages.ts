/** ステージ定義と地形の高さ関数(描画・物理・テストで共有する純粋データ) */

export type GimmickType = 'ramp' | 'parasol' | 'table' | 'soda' | 'car' | 'fountain' | 'barrel';

export interface Gimmick {
  type: GimmickType;
  /** コース上の進行距離(m)。ramp は踏み切り始点 */
  s: number;
  /** 横位置(m) 右が + */
  x: number;
  /** ramp 用 */
  w?: number;
  len?: number;
  h?: number;
  color?: number;
}

/** 通りを横切る高圧線。高く飛びすぎた配達員が引っかかる */
export interface Wire {
  /** コース上の進行距離(m) */
  s: number;
  /** 道の中央でのケーブルの高さ(その地点の路面から) */
  h: number;
}

/** 電線を支える柱の横位置(±) */
export const WIRE_HALF = 6.55;
/** 中央の垂れ下がり(柱の根元はこのぶん高い) */
export const WIRE_SAG = 0.35;

/** 動く通行人。cross は車道を左右に横断し、walk は歩道を行き来する */
export interface Pedestrian {
  kind: 'cross' | 'walk';
  /** cross: 横断する位置 / walk: 往復の中心 */
  s: number;
  /** cross: 走行開始時の横位置 / walk: 歩く歩道の横位置 */
  x: number;
  /** 歩く速さ(m/s) */
  speed: number;
  /** 走行開始時の向き(cross は左右、walk は前後) */
  dir: 1 | -1;
}

/** 見た目の世界観(当たり判定には影響しない) */
export type Theme = 'city' | 'shrine' | 'castle';

export interface Stage {
  id: 1 | 2 | 3;
  theme: Theme;
  name: string;
  subtitle: string;
  customer: string;
  /** [進行距離, 高さ] の折れ線 */
  profile: ReadonlyArray<readonly [number, number]>;
  /** 玄関マット中心の位置 */
  matS: number;
  matX: number;
  startSpeed: number;
  maxSpeed: number;
  accel: number;
  parTime: number;
  gimmicks: ReadonlyArray<Gimmick>;
  wires: ReadonlyArray<Wire>;
  pedestrians: ReadonlyArray<Pedestrian>;
}

export const ROAD_HALF = 6;
/** 左右の建物(±8.9)の手前まで。車道の外は歩道 */
export const STEER_LIMIT = 8.1;
/** 歩道が車道より高い分 */
export const CURB_HEIGHT = 0.14;
/** 通行人が横断で折り返す位置と、walk が往復する片道の長さ */
export const CROSS_HALF = 7.5;
export const WALK_RANGE = 7;
/** 玄関マットから家の壁面までの距離 */
export const HOUSE_FRONT = 2.6;
/**
 * Stage 3 の城門(見た目だけで当たり判定は無い。カメラが石壁に埋まらないように描画側で共有する)。
 * メガジャンプの軌道は路面から約10m、CANNON すると約14.4m まで上がるので、アーチはその上に取る。
 * アーチは |x| < half が開口で、内側の高さは spring + rise * sqrt(1 - (x / half)^2)
 */
export const CASTLE_GATE = { s0: 304, s1: 314, half: 6.25, spring: 10.5, rise: 4.5, wall: 19 } as const;

const ramp = (s: number, x: number, w: number, len: number, h: number): Gimmick => ({ type: 'ramp', s, x, w, len, h });
const g = (type: GimmickType, s: number, x: number, color?: number): Gimmick => ({ type, s, x, color });

const cross = (s: number, x: number, speed: number, dir: 1 | -1): Pedestrian => ({ kind: 'cross', s, x, speed, dir });
const walk = (s: number, x: number, speed: number, dir: 1 | -1): Pedestrian => ({ kind: 'walk', s, x, speed, dir });

/** 連続階段: 平場 + 急な段差の繰り返し */
function stairs(s: number, y: number, count: number, tread: number, drop: number): Array<readonly [number, number]> {
  const pts: Array<readonly [number, number]> = [];
  for (let i = 0; i < count; i++) {
    const s0 = s + i * tread;
    const y0 = y - i * drop;
    pts.push([s0 + tread - 0.3, y0 - 0.12], [s0 + tread, y0 - drop]);
  }
  return pts;
}

export const STAGES: ReadonlyArray<Stage> = [
  {
    id: 1,
    theme: 'city',
    name: 'ダウンタウン急坂',
    subtitle: '急な坂道とテラス席を突っ切る王道コース',
    customer: '坂の下のマルコ',
    profile: [
      [-30, 33], [0, 30], [60, 23], [90, 21.5], [150, 13], [185, 10], [235, 3], [255, 1], [300, 1],
    ],
    matS: 272,
    matX: 0,
    startSpeed: 9,
    maxSpeed: 20,
    accel: 4.2,
    parTime: 18,
    gimmicks: [
      g('table', 34, -3.6), g('car', 52, 3.4, 0x2a9d8f),
      ramp(68, 0, 4, 6, 1.5), g('parasol', 100, -3.2), g('table', 112, 3.0),
      g('car', 128, -2.6, 0xf4a261), g('soda', 146, 2.4),
      g('table', 163, 0), g('car', 178, 3.2, 0x8ecae6), ramp(192, -2.2, 3.6, 6, 1.6),
      g('parasol', 208, -5.0), g('table', 222, -3.4), g('fountain', 236, 3.6),
      g('barrel', 88, 3.4), g('barrel', 150, -2.8), g('barrel', 224, 2.6),
    ],
    wires: [{ s: 104, h: 6.8 }, { s: 143, h: 7.0 }, { s: 216, h: 7.0 }, { s: 244, h: 7.0 }],
    pedestrians: [
      cross(44, -5, 1.4, -1), cross(120, 4, 1.6, -1), cross(155, -3, 1.5, 1), cross(230, 1, 1.7, -1),
      walk(62, 7.55, 1.3, 1), walk(94, -7.55, 1.5, -1), walk(185, -7.55, 1.4, 1),
    ],
  },
  {
    id: 2,
    theme: 'shrine',
    name: '神社の参道石段',
    subtitle: '神社の境内からスタート！鳥居と石段を駆け下りろ',
    customer: '参道下の神主さん',
    profile: [
      [-30, 36], [0, 33], [46, 28],
      ...stairs(46, 28, 7, 5, 0.85),
      [112, 19.5],
      [150, 15],
      ...stairs(150, 15, 6, 6, 0.9),
      [220, 7], [262, 2], [272, 1.5], [320, 1.5],
    ],
    matS: 292,
    matX: 0,
    startSpeed: 9,
    maxSpeed: 20.5,
    accel: 4.5,
    parTime: 19,
    gimmicks: [
      g('table', 26, 2.8), g('table', 34, -2.8), g('soda', 44, 0),
      g('fountain', 96, -2.4), g('parasol', 104, 3.4), g('table', 118, 1.0), g('table', 124, -3.6),
      g('soda', 132, 3.2), g('car', 143, -3.0, 0xe76f51), g('soda', 147, 0.6),
      g('parasol', 196, 5.0), g('fountain', 206, 1.8), g('table', 228, -1.4),
      g('car', 238, 3.4, 0x457b9d), g('soda', 248, -2.6), g('table', 260, 3.0),
      g('barrel', 92, 3.2), g('barrel', 172, 3.2), g('barrel', 214, -2.8),
    ],
    wires: [{ s: 101, h: 7.0 }, { s: 116, h: 7.4 }, { s: 208, h: 7.2 }, { s: 248, h: 7.0 }],
    pedestrians: [
      cross(88, 3.5, 1.5, 1), cross(189, -4, 1.4, 1), cross(218, 5.5, 1.7, 1), cross(254, -6, 1.6, -1),
      walk(60, -7.55, 1.3, 1), walk(132, 7.55, 1.5, -1), walk(232, -7.55, 1.4, -1),
    ],
  },
  {
    id: 3,
    theme: 'castle',
    name: '王都城下町メガジャンプ',
    subtitle: '城下町を爆走！城門を越えて王様へ届けろ',
    customer: 'お城の王様',
    profile: [
      [-30, 52], [0, 48], [80, 33], [120, 30], [200, 14], [250, 7], [262, 6], [300, 3], [320, 1.5], [400, 1.5],
    ],
    matS: 356,
    matX: 0,
    startSpeed: 11,
    maxSpeed: 25,
    accel: 5.5,
    parTime: 18,
    gimmicks: [
      g('car', 40, -3.0, 0xffb703), g('table', 58, 3.0), ramp(70, 2.0, 4, 7, 1.8),
      g('car', 104, 0.4, 0x2a9d8f), g('soda', 118, -3.2), g('parasol', 136, 3.0),
      ramp(154, -1.6, 4.4, 8, 2.0), g('car', 188, 3.4, 0xe63946), g('table', 200, -3.0),
      g('fountain', 220, -3.4), g('car', 236, 1.6, 0x8338ec), g('soda', 252, -1.0),
      // 全幅メガジャンプ台
      ramp(286, 0, 9, 12, 3.4),
      g('barrel', 92, -3.0), g('barrel', 206, 2.8), g('barrel', 272, 3.0),
    ],
    wires: [{ s: 96, h: 6.9 }, { s: 204, h: 7.4 }, { s: 260, h: 7.2 }, { s: 279, h: 7.0 }],
    pedestrians: [
      cross(49, 5, 1.6, 1), cross(145, -5, 1.8, 1), cross(211, 6, 1.5, 1), cross(324, -6, 2.0, 1),
      walk(90, -7.55, 1.4, 1), walk(128, 7.55, 1.3, -1), walk(238, -7.55, 1.6, 1), walk(306, 7.55, 1.5, -1),
    ],
  },
];

export function getStage(id: number): Stage {
  return STAGES.find((st) => st.id === id) ?? STAGES[0]!;
}

/** 折れ線プロフィールから路面の基準高さ */
export function baseHeight(stage: Stage, s: number): number {
  const p = stage.profile;
  if (s <= p[0]![0]) return p[0]![1];
  for (let i = 1; i < p.length; i++) {
    const [s1, y1] = p[i]!;
    if (s <= s1) {
      const [s0, y0] = p[i - 1]!;
      return y0 + ((y1 - y0) * (s - s0)) / (s1 - s0);
    }
  }
  return p[p.length - 1]![1];
}

/** 電線の横位置 x での絶対高さ(描画と当たり判定で共有) */
export function wireHeight(stage: Stage, wire: Wire, x: number): number {
  return baseHeight(stage, wire.s) + wire.h + WIRE_SAG * Math.min(1, (x / WIRE_HALF) ** 2);
}

/** [-half, half] の範囲を往復する位置と、いまの進み方の符号 */
function pingPong(u: number, half: number): [number, 1 | -1] {
  const period = half * 4;
  const m = (((u + half) % period) + period) % period;
  return m <= half * 2 ? [m - half, 1] : [half * 3 - m, -1];
}

export interface PedestrianPose {
  x: number;
  s: number;
  /** 進んでいる向き(x, s の単位ベクトル) */
  dx: number;
  ds: number;
}

/** 時刻 t の通行人の位置(描画・当たり判定・オートパイロットで共有) */
export function pedestrianAt(p: Pedestrian, t: number): PedestrianPose {
  if (p.kind === 'cross') {
    const [x, sign] = pingPong(p.x + p.dir * p.speed * t, CROSS_HALF);
    return { x, s: p.s, dx: sign * p.dir, ds: 0 };
  }
  const [offset, sign] = pingPong(p.dir * p.speed * t, WALK_RANGE);
  return { x: p.x, s: p.s + offset, dx: 0, ds: sign * p.dir };
}

export type ObstacleKind = 'tree' | 'lamp' | 'pole' | 'post' | 'dumpster' | 'hydrant' | 'newsbox' | 'bollard';

/** 歩道の固い小物。見た目と当たり判定で同じ配置を使う */
export interface Obstacle {
  kind: ObstacleKind;
  s: number;
  x: number;
  /** 当たり判定の半幅・半奥行き・高さ */
  halfX: number;
  halfS: number;
  h: number;
}

const OBSTACLE_SIZE: Record<ObstacleKind, readonly [number, number, number]> = {
  tree: [0.19, 0.19, 3],
  lamp: [0.14, 0.14, 4],
  pole: [0.15, 0.15, 8.6],
  post: [0.13, 0.13, 7],
  dumpster: [0.5, 0.98, 1.35],
  hydrant: [0.17, 0.17, 0.85],
  newsbox: [0.23, 0.26, 1.08],
  bollard: [0.1, 0.1, 0.9],
};

export const UTILITY_POLE = { x: -6.55, from: -2, gap: 31, end: 24 } as const;

const obstacleCache = new WeakMap<Stage, Obstacle[]>();

/**
 * 歩道の小物の配置。大きな物は縁石寄りに寄せて、歩道の中央(|x| 7.55〜7.9)は
 * すり抜けられるように空けておく。横断歩道の前後には置かない。
 */
export function sidewalkObstacles(stage: Stage): ReadonlyArray<Obstacle> {
  const cached = obstacleCache.get(stage);
  if (cached) return cached;
  let seed = stage.id * 7919;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out: Obstacle[] = [];
  const add = (kind: ObstacleKind, s: number, x: number) => {
    const [halfX, halfS, h] = OBSTACLE_SIZE[kind];
    out.push({ kind, s, x, halfX, halfS, h });
  };
  const crossing = (s: number, margin: number) => stage.pedestrians.some((p) => p.kind === 'cross' && Math.abs(p.s - s) < margin);
  const clear = (s: number, side: number, half: number) =>
    !crossing(s, half + 2.5) && out.every((o) => Math.sign(o.x) !== side || Math.abs(o.s - s) > o.halfS + half + 1);

  // 電柱(左)と電線の支柱は位置が決まっている
  for (let s = UTILITY_POLE.from; s < stage.matS - UTILITY_POLE.end; s += UTILITY_POLE.gap) add('pole', s, UTILITY_POLE.x);
  for (const w of stage.wires) for (const side of [-1, 1]) add('post', w.s, side * WIRE_HALF);
  for (let s = 6; s < stage.matS - 8; s += 26) if (!crossing(s, 3)) add('lamp', s, 6.55);
  for (const side of [-1, 1]) {
    for (let s = side > 0 ? 24 : 40; s < stage.matS - 30; s += 36 + rnd() * 10) if (clear(s, side, 1)) add('tree', s, side * 6.75);
  }
  for (const side of [-1, 1]) {
    for (let s = -4 + (side > 0 ? 9 : 0); s < stage.matS - 16; s += 15 + rnd() * 9) {
      const choice = Math.floor(rnd() * 4);
      if (choice === 0) {
        if (clear(s, side, 1)) add('dumpster', s, side * 6.75);
      } else if (choice === 1) {
        if (clear(s, side, 0.2)) add('hydrant', s, side * 6.55);
      } else if (choice === 2) {
        if (clear(s, side, 0.3)) add('newsbox', s, side * 8.45);
      } else if (clear(s + 2, side, 2.2)) {
        for (let k = 0; k < 4; k++) add('bollard', s + k * 1.3, side * 6.45);
      }
    }
  }
  obstacleCache.set(stage, out);
  return out;
}

/** 車道より一段高い歩道の分 */
export function curbHeight(x: number): number {
  return Math.abs(x) > ROAD_HALF ? CURB_HEIGHT : 0;
}

/** ジャンプ台と歩道の段差を含めた走行面の高さ */
export function groundHeight(stage: Stage, s: number, x: number): number {
  let h = baseHeight(stage, s) + curbHeight(x);
  for (const gm of stage.gimmicks) {
    if (gm.type !== 'ramp') continue;
    const len = gm.len!;
    if (s >= gm.s && s <= gm.s + len && Math.abs(x - gm.x) <= gm.w! / 2) {
      h += (gm.h! * (s - gm.s)) / len;
    }
  }
  return h;
}
