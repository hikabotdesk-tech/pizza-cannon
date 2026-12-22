/** 荷台の10段ピザ箱: 段ごとのバネ連結(しなり)モデル */
export const BOX_COUNT = 10;
export const BOX_W = 0.68;
export const BOX_H = 0.132;
/** 荷台上の1段目の中心(スクーター基準) */
export const RACK_Y = 0.95;
export const RACK_Z = 0.95;

/** これ以上ずれた段から上は飛んでいく */
const DETACH_OFFSET = 0.66;
/**
 * 荒い運転の「揺さぶり」。横速度の変化量(m/s)を溜め、毎秒 SWAY_CALM ずつ収まる。
 * SWAY_LIMIT を超えると一番上の箱が飛び、SWAY_PER_BOX だけ減る
 */
const SWAY_CALM = 32;
const SWAY_LIMIT = 90;
const SWAY_PER_BOX = 20;
const JOINT_LIMIT = 0.13;

export interface Tower {
  /** まだ荷台に積まれている枚数 */
  count: number;
  dx: number[];
  dz: number[];
  vx: number[];
  vz: number[];
  /** 段と段の隙間(着地でポンと浮く) */
  gap: number;
  gapV: number;
  /** 溜まっている揺さぶり */
  sway: number;
}

export function createTower(): Tower {
  const zero = () => new Array<number>(BOX_COUNT).fill(0);
  return { count: BOX_COUNT, dx: zero(), dz: zero(), vx: zero(), vz: zero(), gap: 0, gapV: 0, sway: 0 };
}

/** ax, az はスクーターの加速度(ワールド) */
export function stepTower(t: Tower, ax: number, az: number, dt: number): void {
  for (let i = 1; i < BOX_COUNT; i++) {
    const k = 230 - i * 15;
    const c = 6.5;
    t.vx[i] = t.vx[i]! + (-k * t.dx[i]! - c * t.vx[i]! - 0.12 * ax) * dt;
    t.vz[i] = t.vz[i]! + (-k * t.dz[i]! - c * t.vz[i]! - 0.12 * az) * dt;
    t.dx[i] = clamp(t.dx[i]! + t.vx[i]! * dt, -JOINT_LIMIT, JOINT_LIMIT);
    t.dz[i] = clamp(t.dz[i]! + t.vz[i]! * dt, -JOINT_LIMIT, JOINT_LIMIT);
  }
  t.gapV += (-260 * t.gap - 11 * t.gapV) * dt;
  t.gap += t.gapV * dt;
  if (t.gap < 0) {
    t.gap = 0;
    t.gapV = Math.abs(t.gapV) * 0.3;
  }
}

/** 衝撃を与える。power はおおよそ m/s */
export function kickTower(t: Tower, lateral: number, forward: number, vertical: number): void {
  for (let i = 1; i < BOX_COUNT; i++) {
    const f = 0.4 + (0.6 * i) / (BOX_COUNT - 1);
    t.vx[i] = t.vx[i]! + lateral * f;
    t.vz[i] = t.vz[i]! + forward * f;
  }
  t.gapV += vertical;
}

export function towerOffset(t: Tower, i: number): { x: number; z: number } {
  let x = 0;
  let z = 0;
  for (let j = 1; j <= i; j++) {
    x += t.dx[j]!;
    z += t.dz[j]!;
  }
  return { x, z };
}

/** ずれ過ぎた最も下の段の番号。無ければ -1 */
export function detachIndex(t: Tower): number {
  let x = 0;
  let z = 0;
  for (let i = 1; i < t.count; i++) {
    x += t.dx[i]!;
    z += t.dz[i]!;
    if (Math.hypot(x, z) > DETACH_OFFSET) return i;
  }
  return -1;
}

/**
 * 左右の切り返しを溜める。dv はこの瞬間の横速度の変化量。
 * 一番上の箱が振り落とされるなら true
 */
export function swayTower(t: Tower, dv: number, dt: number): boolean {
  t.sway = Math.max(0, t.sway + Math.abs(dv) - SWAY_CALM * dt);
  if (t.sway <= SWAY_LIMIT || t.count === 0) return false;
  t.sway -= SWAY_PER_BOX;
  return true;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}
